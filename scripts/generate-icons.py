from PIL import Image, ImageDraw, ImageFont
from pathlib import Path

OUT = Path("assets")
OUT.mkdir(exist_ok=True)
S = 1024
NAVY = (16, 28, 53, 255)
GOLD = (201, 169, 110, 255)
WHITE = (255, 255, 255, 255)
BLUE = (49, 90, 145, 255)

def draw_mark(draw, ox=0, oy=0, scale=1.0):
    def p(x, y): return (int(ox+x*scale), int(oy+y*scale))
    def line(points, fill, width):
        draw.line([p(x,y) for x,y in points], fill=fill, width=max(2,int(width*scale)), joint="curve")
    def wheel(cx, cy, r):
        box=(int(ox+(cx-r)*scale),int(oy+(cy-r)*scale),int(ox+(cx+r)*scale),int(oy+(cy+r)*scale))
        draw.ellipse(box, outline=GOLD, width=max(3,int(22*scale)))
        draw.ellipse((int(ox+(cx-7)*scale),int(oy+(cy-7)*scale),int(ox+(cx+7)*scale),int(oy+(cy+7)*scale)),fill=WHITE)
    wheel(285, 650, 125)
    wheel(740, 650, 125)
    # Motorcycle frame and fork
    line([(285,650),(440,470),(590,650),(410,650),(520,500),(675,500),(740,650)], WHITE, 27)
    line([(675,500),(740,650)], GOLD, 30)
    # Seat, tank, handlebar and rear carrier
    line([(405,465),(525,445),(595,470),(565,510),(455,510)], GOLD, 27)
    line([(430,440),(355,420),(315,445)], WHITE, 24)
    line([(650,475),(700,425),(770,425)], WHITE, 24)
    line([(720,425),(750,470)], GOLD, 22)
    # Headlamp and delivery box
    draw.rounded_rectangle((int(ox+745*scale),int(oy+345*scale),int(ox+895*scale),int(oy+455*scale)),radius=int(20*scale),fill=GOLD)
    draw.rounded_rectangle((int(ox+760*scale),int(oy+360*scale),int(ox+880*scale),int(oy+440*scale)),radius=int(13*scale),fill=NAVY)
    draw.ellipse((int(ox+740*scale),int(oy+485*scale),int(ox+785*scale),int(oy+530*scale)),fill=GOLD)
    # Speed/road accent
    line([(170,820),(850,820)], GOLD, 12)

# Full launcher icon with generous safe margins
icon=Image.new("RGBA",(S,S),NAVY)
d=ImageDraw.Draw(icon)
d.ellipse((72,72,952,952),outline=(201,169,110,110),width=9)
draw_mark(d, 60, 30, 0.88)
icon.convert("RGB").save(OUT/"icon.png",quality=95)

# Android adaptive foreground: transparent canvas and centered artwork
fg=Image.new("RGBA",(S,S),(0,0,0,0))
draw_mark(ImageDraw.Draw(fg), 90, 115, 0.82)
fg.save(OUT/"adaptive-icon.png")

# Native splash: centered mark with FORIRA wordmark
splash=Image.new("RGBA",(S,S),NAVY)
sd=ImageDraw.Draw(splash)
draw_mark(sd, 90, 80, 0.82)
try:
    font=ImageFont.truetype("/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf",82)
except OSError:
    font=ImageFont.load_default()
word="FORIRA"
bbox=sd.textbbox((0,0),word,font=font)
sd.text(((S-(bbox[2]-bbox[0]))/2,820),word,font=font,fill=WHITE,stroke_width=0)
splash.convert("RGB").save(OUT/"splash.png",quality=95)
