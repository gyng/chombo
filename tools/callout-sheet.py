"""Put the callout screenshots side by side for review."""
import os
from PIL import Image
n=['2000','3900','8000','12000','16000','24000','32000'];o=Image.new('RGB',(270*7,3*584),(90,90,90))
for i,a in enumerate(n):
    for j in range(3):
        f=f'runs/callouts/{a}-{j+1}.png'
        if os.path.exists(f): o.paste(Image.open(f).convert('RGB').resize((266,576)),(270*i,584*j))
o.save('runs/callouts/sheet.png')

styles=['neon','showdown','bowling','fever'];cells=[(f'{a}-{w}',j) for w,j in (('8000',1),('8000',3),('32000',4)) for a in styles]
o=Image.new('RGB',(400*4,3*866),(90,90,90))
for k,(a,j) in enumerate(cells):
    f=f'runs/callouts/{a}-{j}.png'
    if os.path.exists(f): o.paste(Image.open(f).convert('RGB').resize((396,857)),(400*(k%4),866*(k//4)))
o.resize((1200,1949)).save('runs/callouts/styles.png')
