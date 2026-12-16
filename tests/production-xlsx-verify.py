import zipfile
import xml.etree.ElementTree as ET
ns = {'s':'http://schemas.openxmlformats.org/spreadsheetml/2006/main'}
with zipfile.ZipFile('/tmp/estoque-export-test.xlsx') as z:
    assert z.testzip() is None
    for path in z.namelist():
        ET.fromstring(z.read(path))
    sheet = ET.fromstring(z.read('xl/worksheets/sheet1.xml'))
    cells = {c.attrib['r']: c for c in sheet.findall('.//s:c', ns)}
    assert cells['A4'].attrib['t'] == 'inlineStr'
    assert cells['A4'].find('.//s:t',ns).text == '=1+1'
    assert cells['A5'].find('.//s:t',ns).text == 'Açaí & <teste>'
    assert cells['B4'].find('s:v',ns).text == '123.45'
    assert cells['C4'].find('s:v',ns) is None
    assert not sheet.findall('.//s:f', ns)
print('XLSX: estrutura ZIP, XML, valores e prevenção de fórmulas aprovados.')
