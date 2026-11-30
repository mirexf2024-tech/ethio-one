from pathlib import Path
import cv2
import numpy as np

src = Path("1796061568845.jpg")
out = Path("public/ethio-one-logo-transparent.png")
out.parent.mkdir(parents=True, exist_ok=True)
image = cv2.imread(str(src), cv2.IMREAD_COLOR)
if image is None:
    raise SystemExit("Could not read source logo image")
b, g, r = cv2.split(image)
maxc = np.maximum(np.maximum(r, g), b)
minc = np.minimum(np.minimum(r, g), b)
neutral_bright = ((minc >= 165) & ((maxc - minc) <= 34)).astype(np.uint8)
count, labels = cv2.connectedComponents(neutral_bright, connectivity=8)
edge_labels = np.unique(np.concatenate([labels[0,:], labels[-1,:], labels[:,0], labels[:,-1]]))
remove = np.isin(labels, edge_labels) & (labels != 0)
alpha = np.where(remove, 0, 255).astype(np.uint8)
rgba = cv2.cvtColor(image, cv2.COLOR_BGR2BGRA)
rgba[:,:,3] = alpha
cv2.imwrite(str(out), rgba)
print(f"Generated {out}, {out.stat().st_size} bytes")
