"""Shape raw generated SFX into game one-shots: find the main onset, cut, envelope, normalise, write mp3.
usage: python shape.py rawdir outdir"""
import sys, os, subprocess, numpy as np
SR = 44100
# name: (length s, mode)  mode 'hit' = exponential decay from the onset, 'body' = keep shape, fade the tail
SPEC = {
  'shot1': (0.24, 'hit'), 'shot2': (0.24, 'hit'), 'shot3': (0.24, 'hit'), 'shot4': (0.24, 'hit'), 'shotBig': (0.5, 'hit'), 'rail': (1.3, 'hit'),
  'charge': (0.8, 'body'), 'hit': (0.16, 'hit'), 'clank': (0.3, 'hit'), 'roll': (0.4, 'body'), 'hurt': (0.42, 'hit'),
  'pulse': (1.1, 'hit'), 'surge': (2.6, 'body'), 'zap': (0.35, 'hit'), 'foeShot': (0.3, 'hit'), 'foeRing': (0.8, 'body'),
  'boom': (1.9, 'hit'), 'pop': (0.55, 'hit'), 'pickup': (0.9, 'body'), 'door': (2.0, 'body'), 'alarm': (1.4, 'body'),
  'lift': (2.6, 'body'), 'bite': (0.3, 'hit'), 'spawn': (0.9, 'body'), 'static': (0.7, 'body'), 'thunder': (4.8, 'body'),
  'slam': (1.25, 'hit'), 'sting': (2.9, 'body'), 'bike': (3.6, 'body'), 'drone': (1.0, 'body'),
  'shieldBreak': (0.75, 'hit'), 'shieldOn': (1.0, 'body'), 'slip': (1.5, 'body'), 'echo': (1.1, 'hit'), 'overclock': (1.2, 'body'),
  'step': (0.22, 'hit'), 'skid': (0.6, 'body'), 'skitter': (0.6, 'body'), 'stomp': (1.0, 'hit'), 'gull': (1.0, 'body'),
  'turret': (0.27, 'body'), 'shells': (0.6, 'body'), 'twirl': (1.0, 'body'), 'reprint': (2.6, 'body'), 'clear': (1.2, 'body'),
}
def load(p):
    raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', p, '-f', 'f32le', '-ac', '1', '-ar', str(SR), '-'], capture_output=True).stdout
    return np.frombuffer(raw, np.float32).copy()
def rms(x, w):
    k = np.ones(w) / w
    return np.sqrt(np.convolve(x * x, k, 'same'))
src, dst = sys.argv[1], sys.argv[2]
os.makedirs(dst, exist_ok=True)
for name, (L, mode) in SPEC.items():
    p = os.path.join(src, f'raw_{name}.mp3')
    if not os.path.exists(p): print('missing', name); continue
    x = load(p); x -= x.mean()
    if np.abs(x).max() < 1e-4: print('SILENT', name); continue
    x /= np.abs(x).max()
    e = rms(x, int(SR * 0.005))
    thr = {'thunder': 0.06, 'alarm': 0.08, 'gull': 0.1, 'slip': 0.1, 'drone': 0.1}.get(name, 0.25)
    on = int(np.argmax(e > e.max() * thr))
    s = max(0, on - int(SR * 0.004))
    y = x[s:s + int(L * SR)].copy()
    n = len(y); t = np.arange(n) / SR
    env = np.minimum(1, t / 0.003)
    if mode == 'hit': env *= np.exp(-t / (L / 4.6))
    else:
        f = max(1, int(n * 0.3)); env[-f:] *= np.linspace(1, 0, f) ** 1.5
    y *= env
    y /= max(1e-6, np.abs(y).max()); y *= 0.89
    out = os.path.join(dst, f'{name}.mp3')
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'f32le', '-ar', str(SR), '-ac', '1', '-i', '-', '-c:a', 'libmp3lame', '-b:a', '64k', out], input=y.astype(np.float32).tobytes())
    db = 20 * np.log10(np.sqrt((y ** 2).mean()) + 1e-9)
    print(f'{name:12s} onset {on / SR:.2f}s  len {n / SR:.2f}s  rms {db:.0f} dB  {os.path.getsize(out) // 1024} KB')
