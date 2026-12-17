from PIL import Image, ImageDraw
R = ['11110', '10001', '10001', '11110', '10100', '10010', '10001']
def art(size, bg, span):
    s = 4; im = Image.new('RGBA', (size * s, size * s), bg); d = ImageDraw.Draw(im)
    step = size * s * span / 7; x0 = size * s / 2 - step * 3; y0 = size * s / 2 - step * 3
    dot = lambda x, y, r, c: d.ellipse([x - r, y - r, x + r, y + r], fill=c)
    for j in range(7):
        for i in range(7):
            on = i < 5 and R[j][i] == '1'
            if on: dot(x0 + i * step, y0 + j * step, step * .4, (255, 255, 255, 255))
    dot(x0 + 6 * step, y0 + 6 * step, step * .48, (215, 25, 33, 255))
    return im.resize((size, size), Image.LANCZOS)
art(432, (0, 0, 0, 0), .46).save('res/drawable-xxxhdpi/ic_front.png')
art(192, (0, 0, 0, 255), .66).save('res/mipmap-xxxhdpi/ic_launcher.png')
