import sys, os, time
sys.path.insert(0, r'C:\Users\26896\Desktop\原理图规范优化DSH\datasheet-mcp\src\pdf\py')
sys.stdout.reconfigure(encoding='utf-8')
import pdf_engine as P
print('avail', P.ocr_available(), '| dir', P.tesseract_dir())
print('tessdata', P.tessdata_dir())
doc = P.open_pdf(r'C:\Users\26896\Desktop\原理图规范优化DSH\datasheet-mcp\cache\pdfs\_scan_test.pdf')
print('probe', P.cmd_probe(doc, {}))
t0 = time.time()
txt = P.page_text_ocr(doc.load_page(0))
print('ocr chars', len(txt), 'in', round(time.time() - t0, 1), 's')
print('--- head ---')
print(txt[:600])
