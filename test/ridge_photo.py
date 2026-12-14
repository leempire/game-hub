"""实点下载，用浏览器解码成片。只读取本次点击产生的文件。"""

from base64 import b64encode
import re
from playwright.sync_api import expect
from e2e_gold_miner_smoke import OUTPUT


def save_photo(page, shot, label, edge=1920):
    button = page.get_by_test_id('ridge-save-photo')
    expect(button).to_be_in_viewport(ratio=0.99)
    with page.expect_download(timeout=25000) as download:
        button.click()
    expect(button).to_contain_text('已发起下载')
    item = download.value
    assert re.fullmatch(r'Wuling-\d+-' + str(shot['no']) + r'\.jpg', item.suggested_filename)
    file = OUTPUT / ('ridge-print-' + label + '.jpg')
    item.save_as(file)
    data = file.read_bytes()
    assert data[:3] == b'\xff\xd8\xff' and len(data) > 12000
    w, h, samples = page.evaluate("""async (data) => {
      const img = new Image();
      img.src='data:image/jpeg;base64,'+data;
      await img.decode();
      const canvas = document.createElement('canvas');
      canvas.width = 32;
      canvas.height = 20;
      const c = canvas.getContext('2d');
      c.drawImage(img, 0, 0, 32, 20);
      const rgb = c.getImageData(0,0,32,20).data;
      return [img.width, img.height, Array.from(rgb).filter((v,i)=>i%4!==3)];
    }""", b64encode(data).decode())
    assert max(w, h) == edge and abs(w/h - shot['aspect']) < 0.007, (w, h, shot['aspect'])
    assert max(samples) - min(samples) > 80
    assert sum(samples[:96]) > 2000 and sum(samples[-96:]) > 2000
    print(f'{label} · {w}×{h} · {len(data)} bytes', flush=True)
    return samples
