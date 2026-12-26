"""Local checks. No microphone or speaker activity."""
import sys
import os
import unittest
from unittest.mock import patch
from pathlib import Path
os.chdir(Path(__file__).resolve().parents[1])
sys.path[:0]=['.','lib']
import numpy as np
from sound import Analyzer, Commands, voice_monitor


class SoundTests(unittest.TestCase):
    def test_silence(self):
        a=Analyzer(44100)
        for i in range(90):
            out=a.process(np.zeros(a.hop))
        self.assertEqual(out['beat'],0)
        self.assertEqual(out['level'],0)
        self.assertFalse(any(out['spectrum']))

    def test_rhythm(self):
        for rate in (44100,48000,96000,176400,192000):
            a=Analyzer(rate)
            for i in range(500):
                data=np.zeros(a.hop)
                if i%25==0:
                    data[:300]=np.random.default_rng(42).normal(0,.15,300)
                out=a.process(data)
            self.assertAlmostEqual(out['bpm'],120,delta=2)
            self.assertEqual(out['beat'],20)
            self.assertEqual(len(out['spectrum']),24)
            self.assertEqual(len(out['spectrum']),24)

    def test_speech(self):
        self.assertEqual(Commands().recognize(bytes(32000)),'cheer')

    @patch('sound.winsound.PlaySound')
    def test_monitor(self,play):
        voice_monitor(np.zeros(16000))
        self.assertEqual(play.call_args.args[0][:4],b'RIFF')


if __name__=='__main__':
    unittest.main()
