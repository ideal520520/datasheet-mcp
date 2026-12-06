import sys, fitz
sys.stdout.reconfigure(encoding='utf-8')
src = fitz.open(r'C:\Users\26896\Desktop\原理图规范优化DSH\datasheet-mcp\cache\pdfs\TPS5430.pdf')
pix = src[2].get_pixmap(dpi=200)
out = fitz.open()
page = out.new_page(width=pix.width * 72 / 200, height=pix.height * 72 / 200)
page.insert_image(page.rect, stream=pix.tobytes('png'))
out.save(r'C:\Users\26896\Desktop\原理图规范优化DSH\datasheet-mcp\cache\pdfs\_scan_test.pdf')
print('made', pix.width, pix.height)
