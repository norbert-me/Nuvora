from app.uploads import anhang_kopf, ohne_punkte


def test_nur_der_punkt_vor_der_endung_bleibt():
    assert ohne_punkte("noten-7.5_LZ-hj1.zip") == "noten-7_5_LZ-hj1.zip"
    assert ohne_punkte("a.b.c.pdf") == "a_b_c.pdf"
    assert ohne_punkte("ohne") == "ohne"


def test_kopfzeile_traegt_den_bereinigten_namen():
    k = anhang_kopf("Sitzplan 7.5.json")
    assert 'filename="Sitzplan 7_5.json"' in k and "7_5.json" in k
