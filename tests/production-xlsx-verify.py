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

with zipfile.ZipFile('/tmp/estoque-export-styled.xlsx') as z:
    assert z.testzip() is None
    for path in z.namelist():
        ET.fromstring(z.read(path))
    sheet = ET.fromstring(z.read('xl/worksheets/sheet1.xml'))
    styles = ET.fromstring(z.read('xl/styles.xml'))
    cells = {c.attrib['r']:c for c in sheet.findall('.//s:c',ns)}
    assert sheet.find('s:autoFilter',ns).attrib['ref'] == 'A5:G7'
    assert sheet.find('.//s:pane',ns).attrib['topLeftCell'] == 'A6'
    assert len(sheet.findall('s:cols/s:col',ns)) == 7
    assert cells['A1'].attrib['s'] == '1'
    assert cells['A5'].attrib['s'] == '3'
    assert cells['A6'].attrib['s'] == '6'
    assert cells['A6'].find('s:v',ns).text == '46268'
    assert cells['G6'].attrib['s'] == '4'
    assert cells['G6'].find('s:v',ns).text == '79.95'
    assert styles.find('s:cellXfs',ns).attrib['count'] == '7'
    assert 'R$' in styles.find('s:numFmts/s:numFmt',ns).attrib['formatCode']
    assert not sheet.findall('.//s:f',ns)
print('V16: estilos, filtro, congelamento, datas e moeda aprovados.')
