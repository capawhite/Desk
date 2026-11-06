import chess

from parse_annotated import chapter_to_blocks, detect_games, parse_game_body, split_clases
from spanish_san import spanish_to_english


ALMASI = """
Almasi, Z - De la Villa García, J
Pamplona 68/(107), 1996
1.e4 c6 2.d4 d5 3.e5 c5 [El segundo jugador comienza con la agresión central.]
4.dxc5 Cc6 5.Ab5 [Fíjese] 5...e6 6.Ae3 Cge7 7.c3 Ad7 8.Axc6 Axc6 9.Cf3 9...Cf5
10.Ad4 [mucho mejor es 10...Dc7 Almasi, Z.] 10...Cxd4 11.Dxd4 a5 12.b4
[Otra posibilidad es, 12.a4] 12...axb4 13.cxb4 b6 14.cxb6 Ta4 15.a3 Ab5
16.Cfd2 Da8 17.Cc3 Txb4 18.b7 1-0.
"""


def test_spanish_to_english():
    assert spanish_to_english("Cc6") == "Nc6"
    assert spanish_to_english("Ab5") == "Bb5"
    assert spanish_to_english("Dxd4") == "Qxd4"
    assert spanish_to_english("Ta4") == "Ra4"
    assert spanish_to_english("Cge7") == "Nge7"
    assert spanish_to_english("0-0") == "O-O"


def test_almasi_mainline_and_variation():
    tree, inlines, result = parse_game_body(ALMASI)
    assert result == "1-0"
    assert len(tree.mainline) >= 18
    sans = [tree.nodes[i].san for i in tree.mainline]
    assert sans[:6] == ["e4", "c6", "d4", "d5", "e5", "c5"]
    assert "b4" in sans
    var_sans = [n.san for n in tree.nodes.values()]
    assert "Dc7" in var_sans
    assert "Cxd4" in sans
    b4 = next(n for n in tree.nodes.values() if n.san == "b4" and n.id in tree.mainline)
    board_fen = b4.fen_after.split()[0]
    # White pawn on b4 after 12.b4 (rank 4 is the 5th field from the top).
    assert "P" in board_fen
    assert any(p.type == "move" for p in inlines)


def test_split_clases_skips_toc():
    text = """
Índice
Clase #1. Introducción. 8
Clase #2: La Variante. 13
===== PAGE 8 =====
Clase #1. Introducción.
Cuerpo largo de la introduccion que supera ochenta caracteres para no ser
descartado como un stub de tabla de contenidos y continuar el relato historico.
Clase #2: La Variante del Avance con Blancas.
Otro cuerpo suficientemente largo para la segunda clase con ideas de las blancas
y varios parrafos de explicacion sobre 3...c5 y 3...Af5.
"""
    clases = split_clases(text)
    nums = [c[0] for c in clases]
    assert 1 in nums and 2 in nums


MOVSESIAN = """
1.e4 c6 2.d4 d5 3.e5 c5 4.dxc5 [Nuevamente el segundo jugador se enfrenta con
la misma idea. 4...Cc6 5.Ab5 e6 6.Ae3 Cge7 7.c3 [nota interior] 7...Ad7 8.Axc6
Axc6 9.Cf3 Cf5 10.Ad4 [mucho mejor es 10...Dc7] 10...Cxd4 11.Dxd4 a5 12.b4
axb4 13.cxb4 b6 14.cxb6 Ta4 15.a3] 1-0
"""

NESTED_VAR = """
1.e4 c5 2.c3 d5 3.e5 d4 4.Cf3 Cc6 5.Ae2 e6 6.O-O Cge7 7.d3 b6 8.Cbd2 Aa6
9.a4 Cg6 10.Te1 Ae7 11.b4 O-O 12.Cb3 Dc7 13.Ad2 Tad8 14.h3 h6 15.Dc2
(15...dxc3 16.b5 16...Axb5) 15...Db7
"""


def _node_by_san_ply(tree, san: str, ply: int):
    return next(n for n in tree.nodes.values() if n.san == san and n.ply == ply)


def test_movsesian_swallowed_comment_and_captures():
    tree, inlines, result = parse_game_body(MOVSESIAN)
    assert result == "1-0"
    sans = [tree.nodes[i].san for i in tree.mainline]
    assert sans[:8] == ["e4", "c6", "d4", "d5", "e5", "c5", "dxc5", "Cc6"]
    for token in ("Ad7", "Axc6", "Cf3", "Cf5", "Ad4", "Cxd4", "Dxd4"):
        assert token in sans, token

    dxc5 = _node_by_san_ply(tree, "dxc5", 7)
    ad7 = _node_by_san_ply(tree, "Ad7", 14)
    assert ad7.parent_id != dxc5.id
    assert ad7.parent_id == _node_by_san_ply(tree, "c3", 13).id

    axc6 = _node_by_san_ply(tree, "Axc6", 15)
    after_axc6 = chess.Board(axc6.fen_after)
    assert after_axc6.piece_at(chess.C6) is not None
    assert after_axc6.piece_at(chess.C6).piece_type == chess.BISHOP
    assert after_axc6.piece_at(chess.B5) is None

    clickable = {p.node_id for p in inlines if p.type == "move"}
    for san, ply in (("Ad7", 14), ("Axc6", 15), ("Axc6", 16), ("Cf3", 17), ("Cf5", 18),
                     ("Ad4", 19), ("Cxd4", 20), ("Dxd4", 21)):
        node = _node_by_san_ply(tree, san, ply)
        assert node.id in clickable, san


def test_comment_variation_is_sibling_not_mainline():
    tree, _, _ = parse_game_body(MOVSESIAN)
    cxd4 = _node_by_san_ply(tree, "Cxd4", 20)
    dc7 = _node_by_san_ply(tree, "Dc7", 20)
    assert cxd4.parent_id == dc7.parent_id
    assert cxd4.id in tree.mainline
    assert dc7.id not in tree.mainline
    ad4 = _node_by_san_ply(tree, "Ad4", 19)
    assert set(ad4.children) == {cxd4.id, dc7.id}


def test_nested_paren_variation_then_resume():
    tree, inlines, _ = parse_game_body(NESTED_VAR)
    qc2 = _node_by_san_ply(tree, "Dc2", 29)
    db7 = _node_by_san_ply(tree, "Db7", 30)
    dxc3 = _node_by_san_ply(tree, "dxc3", 30)
    axb5 = _node_by_san_ply(tree, "Axb5", 32)
    assert db7.parent_id == qc2.id
    assert dxc3.parent_id == qc2.id
    assert db7.id in tree.mainline
    assert dxc3.id not in tree.mainline
    assert axb5.parent_id == _node_by_san_ply(tree, "b5", 31).id
    clickable = {p.node_id for p in inlines if p.type == "move"}
    assert dxc3.id in clickable and axb5.id in clickable and db7.id in clickable


def test_year_does_not_glue_to_move_one():
    tree, _, _ = parse_game_body("Calvia ol(), 20041.e4 c6 2.d4 d5")
    sans = [tree.nodes[i].san for i in tree.mainline]
    assert sans[:4] == ["e4", "c6", "d4", "d5"]


def test_nested_brackets_do_not_swallow_rest():
    body = (
        "1.e4 c6 2.d4 d5 3.e5 c5 4.dxc5 [Nota 4...Cc6 5.Ab5 "
        "[comentario interior] 5...e6] 6.Ae3"
    )
    tree, inlines, _ = parse_game_body(body)
    sans = [tree.nodes[i].san for i in tree.mainline]
    assert sans == ["e4", "c6", "d4", "d5", "e5", "c5", "dxc5", "Cc6", "Ab5", "e6", "Ae3"]
    clickable = {p.node_id for p in inlines if p.type == "move"}
    assert _node_by_san_ply(tree, "Ae3", 11).id in clickable
    leftover = "".join(p.text for p in inlines if p.type == "text")
    assert "5...e6" not in leftover
    assert "6.Ae3" not in leftover


THEORY = """
Después de las jugadas iniciales 1.e4 c6 2.d4 d5 3.e5 obtenemos la posición
principal. Veamos 3...c5.
Las dos respuestas son, A. 4.Cf3 y B. 4.dxc5.
A. 4.Cf3
Ahora lo más común es 4...Cc6 5.c4
A.1) 5...Ag4 6.cxd5 Dxd5
A.2) 5...e6 6.cxd5
B. 4.dxc5
B.1) 4...Cc6 5.Ab5
Partidas Complementarias:
(1) Iordachescu, V - Zelcic, R
Dresde, 2003
1.e4 c6 2.d4 d5 3.e5 c5 4.Cf3 Ag4 1-0
"""


def test_theory_branches_are_siblings():
    tree, inlines, _ = parse_game_body(THEORY.split("Partidas Complementarias:")[0])
    e5 = _node_by_san_ply(tree, "e5", 5)
    c5 = _node_by_san_ply(tree, "c5", 6)
    assert c5.parent_id == e5.id
    cf3 = _node_by_san_ply(tree, "Cf3", 7)
    dxc5 = _node_by_san_ply(tree, "dxc5", 7)
    assert cf3.parent_id == c5.id
    assert dxc5.parent_id == c5.id
    c4 = _node_by_san_ply(tree, "c4", 9)
    ag4 = _node_by_san_ply(tree, "Ag4", 10)
    assert ag4.parent_id == c4.id
    clickable = {p.node_id for p in inlines if p.type == "move"}
    assert cf3.id in clickable and dxc5.id in clickable and ag4.id in clickable
    sans = [tree.nodes[i].san for i in tree.mainline]
    assert sans[:5] == ["e4", "c6", "d4", "d5", "e5"]


def test_restated_early_move_does_not_truncate_mainline():
    text = (
        "Después de las jugadas iniciales 1.e4 c6 2.d4 d5 3.e5 obtenemos la "
        "posición principal. Veamos 3...c5. A. 4.Cf3 4...Cc6 5.c4 5...Ag4. "
        "Al segundo jugador realizar en la primera jugada 1...c6. "
        "Luego de las jugadas iniciales 1.e4 c6 2.d4 d5 3.e5 ahora es 3...Af5. "
        "4.Cf3 e6 5.Ae2"
    )
    tree, _, _ = parse_game_body(text)
    sans = [tree.nodes[i].san for i in tree.mainline]
    assert sans[:5] == ["e4", "c6", "d4", "d5", "e5"]
    assert "Af5" in sans
    assert sans[5] == "Af5"


def test_complementary_games_split_from_theory():
    chapter = chapter_to_blocks(10, "La Teoría de La Variante del Avance", THEORY, draft=True)
    kinds = [b["type"] for b in chapter["blocks"]]
    assert kinds[0] == "game"
    theory = chapter["blocks"][0]
    assert theory["white"] == "Teoría"
    assert "Cf3" in {n["san"] for n in theory["nodes"].values()}
    games = [b for b in chapter["blocks"] if b.get("white") == "Iordachescu, V"]
    assert len(games) == 1
    assert games[0]["black"].startswith("Zelcic")


def test_citation_is_not_a_game_header():
    text = "13.Cf4 0-0-0 (Schaufelberger, H - Pytel, K; Suisse - Polonia 17/213 1974) 14.Axf5"
    assert detect_games(text) == []
    line = "Suisse - Polonia 17/213, 1974\n1.e4 c6 2.d4 d5"
    assert detect_games(line) == []
