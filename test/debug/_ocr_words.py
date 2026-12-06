import sys, os, time
sys.path.insert(0, r'C:\Users\26896\Desktop\原理图规范优化DSH\datasheet-mcp\src\pdf\py')
sys.stdout.reconfigure(encoding='utf-8')
import pdf_engine as P
P.prepare_ocr_env()
doc = P.open_pdf(r'C:\Users\26896\Desktop\原理图规范优化DSH\datasheet-mcp\cache\pdfs\_scan_test.pdf')
page = doc.load_page(0)
t0 = time.time()
tp = page.get_textpage_ocr(dpi=220, full=True, language='chi_sim+eng', tessdata=P.tessdata_dir())
words = page.get_text('words', textpage=tp)
print('words', len(words), 'in', round(time.time()-t0,1), 's')
for w in words[:8]:
    print([round(x,1) for x in w[:4]], repr(w[4]))
