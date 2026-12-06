import sys, time
sys.path.insert(0, r'C:\Users\26896\Desktop\原理图规范优化DSH\datasheet-mcp\src\pdf\py')
sys.stdout.reconfigure(encoding='utf-8')
import pdf_engine as P
doc = P.open_pdf(r'C:\Users\26896\Desktop\原理图规范优化DSH\datasheet-mcp\cache\pdfs\_scan_test.pdf')
t0 = time.time()
res = P.cmd_ocr(doc, {"page": 1, "table": True, "max_chars": 60})
pg = res["pages"][0]
print("chars", pg["chars"], "table rows", len(pg.get("table", [])), "in", round(time.time()-t0,1), "s")
for r in pg.get("table", [])[:14]:
    print("  ", [c[:22] for c in r][:5])
