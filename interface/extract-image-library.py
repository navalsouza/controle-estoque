"""Extrai somente os 62 JPG conhecidos; não extrai caminhos arbitrários."""
import hashlib, pathlib, sys, zipfile
source, target = map(pathlib.Path, sys.argv[1:])
expected = ["abacaxi","acai","acucar","amendoim","aveia","banana_caramelada","banana_e_canela","brigadeiro","caramelo","cassis","cereja","chiclete","chocoball","chocolate","chocolate_avela","chocolate_belga","chocolate_branco","chocolate_f_negra","chocolate_suico","chocomenta","colher_colorida","colher_grande","copo_200_ml","copo_250_ml","copo_300_ml","copo_400_ml","copo_500_ml","copo_700_ml","descartaveis","doce_de_leite","fini_banana","fini_beijinho","fini_dentadura","flocos_de_arroz","frutas_vermelhas","granola","granulado_de_chocolate","graviola","guarana","guardanapo","leite","leite_condensado","leite_em_po","limao","luva","maca_verde","maracuja","mel","menta","morango","morango_ao_leite","morango_fruta","morango_silvestre","ovomaltine","pacoca","porto_ice","pote_1_l","sacola_de_lixo","sacola_de_plastico","sucrilhos","tutti_frutti","uva"]
if hashlib.sha256(source.read_bytes()).hexdigest() != "2dbaad007ad069656236a7bcf887a9b44e318baf010f1a4bcbe5b30f6861927d":
    raise SystemExit("ZIP de imagens divergente")
with zipfile.ZipFile(source) as archive:
    names = archive.namelist()
    wanted = {f"Imagens/{key}.jpg" for key in expected}
    if set(n for n in names if n.startswith("Imagens/")) != wanted or len(names) != len(set(names)):
        raise SystemExit("Conteúdo inesperado")
    if archive.testzip() is not None:
        raise SystemExit("ZIP inválido")
    target.mkdir(parents=True, exist_ok=True)
    for key in expected:
        data = archive.read(f"Imagens/{key}.jpg")
        if not (20 < len(data) <= 100000 and data.startswith(b"\xff\xd8") and data.endswith(b"\xff\xd9")):
            raise SystemExit(f"JPEG inválido: {key}")
        (target / f"{key}.jpg").write_bytes(data)
print(f"Biblioteca: {len(expected)} imagens verificadas e publicadas.")
