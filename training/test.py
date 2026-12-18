"""Offline checks. Only the synthetic fixture is used, with no connection to a cluster."""
import json
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest

SCRIPT = Path(__file__).resolve().with_name('ask')


class PipelineTest(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name) / 'example input'
        self.cli('init')

    def cli(self, *args, ok=True):
        result = subprocess.run([sys.executable, str(SCRIPT), '--data', str(self.root), *args],
                                capture_output=True, text=True)
        self.assertEqual(result.returncode == 0, ok, result.stderr)
        return result.stdout if ok else result.stderr

    def build(self):
        self.cli('approve')
        return self.root / self.cli('build').splitlines()[-1]

    def test_private_source_and_answer_boundaries(self):
        marker = 'local-only-note'
        with (self.root / 'source.txt').open('a') as notes:
            notes.write(marker)
        self.cli('review')
        self.cli('build', ok=False)
        out = self.build()
        data = (out / 'dataset.json').read_text()
        guide = (out / 'public.json').read_text()
        self.assertNotIn(marker, data + guide)
        self.assertNotIn('source.txt', guide)
        for text in json.loads(guide)['answers'].values():
            self.assertNotIn(text, data)
        obj = json.loads(data)
        seen = set()
        for split in ('train', 'dev', 'test'):
            for question, expected in obj[split]:
                self.assertNotIn(question, seen)
                self.assertNotIn(json.dumps(question), guide)
                self.assertTrue(set(expected) <= set(obj['keys']))
                seen.add(question)
        self.assertEqual(out, self.root / self.cli('build').splitlines()[-1])

    def test_edits_and_review(self):
        first = self.build()
        profile = self.root / 'profile.md'
        prior = profile.read_text()
        profile.write_text(prior.replace("I'm Nella", 'I am Nella'))
        self.cli('build', ok=False)
        self.assertEqual(first, self.build())
        profile.write_text(prior + '- What is this page about?\n')
        self.assertNotEqual(first, self.build())
        notes = self.root / 'source.txt'
        new = self.root / 'revision.txt'
        previous = notes.read_text()
        new.write_text(previous + 'More notes\n')
        self.cli('import', str(new))
        self.assertEqual(next((self.root / 'history').glob('*/source.txt')).read_text(), previous)
        self.cli('approve', ok=False)
        (self.root / 'corrections.md').write_text('No publishable changes.')
        self.build()

    def test_privacy_and_missing_weights(self):
        out = self.build()
        (out / 'adapter.gguf').write_bytes(b'invalid')
        self.cli('export', ok=False)
        self.assertFalse((out / 'export').exists())
        (self.root / 'blocked.txt').write_text('stoneware')
        self.cli('approve', ok=False)
        (self.root / 'blocked.txt').write_text('')
        with (self.root / 'profile.md').open('a') as f:
            f.write('- May I email me@example.org?\n')
        self.cli('approve', ok=False)

    def test_refuse_repository_as_data_directory(self):
        self.root = SCRIPT.parent / 'demo'
        self.assertIn('outside the repository', self.cli('init', ok=False))
        self.assertFalse(self.root.exists())


if __name__ == '__main__':
    unittest.main()
