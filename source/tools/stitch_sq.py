# Join two screenshots of a square picture shown 1368 wide (top part, then bottom part) into one 1368x1368 image.
import sys
from PIL import Image
top, bot, out = sys.argv[1:4]
W = 1368; H = 743
a = Image.open(top).convert('RGB'); b = Image.open(bot).convert('RGB')
im = Image.new('RGB', (W, W))
im.paste(b, (0, W - H)); im.paste(a.crop((0, 0, W, H)), (0, 0))
im.save(out, quality=95)
