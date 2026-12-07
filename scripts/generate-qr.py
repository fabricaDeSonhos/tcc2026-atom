#!/usr/bin/env python3
"""Gera QR codes em SVG, sem dependências externas (ISO/IEC 18004).

Uso: python3 scripts/generate-qr.py <saida.svg> <texto>

Modo byte, correção de erros nível M, versões 1 a 3 (até 42 bytes), com
escolha da máscara de menor penalidade. Após gerar, o próprio script lê o
símbolo de volta (formato, máscara, Reed-Solomon e dados) e falha se o
conteúdo decodificado não for igual ao texto de entrada.
"""
import sys

# versão -> (codewords de dados, codewords de correção), nível M, um bloco
VERSIONS_M = {1: (16, 10), 2: (28, 16), 3: (44, 26)}
ALIGNMENT = {1: [], 2: [6, 18], 3: [6, 22]}
ECL_M_FORMAT_BITS = 0  # L=1, M=0, Q=3, H=2

# ---------- GF(256) / Reed-Solomon ----------
EXP, LOG = [0] * 512, [0] * 256
_x = 1
for _i in range(255):
    EXP[_i] = _x
    LOG[_x] = _i
    _x <<= 1
    if _x & 0x100:
        _x ^= 0x11D
for _i in range(255, 512):
    EXP[_i] = EXP[_i - 255]


def gf_mul(a, b):
    return 0 if a == 0 or b == 0 else EXP[LOG[a] + LOG[b]]


def rs_divisor(degree):
    result = [0] * (degree - 1) + [1]
    root = 1
    for _ in range(degree):
        for j in range(degree):
            result[j] = gf_mul(result[j], root)
            if j + 1 < degree:
                result[j] ^= result[j + 1]
        root = gf_mul(root, 2)
    return result


def rs_remainder(data, divisor):
    result = [0] * len(divisor)
    for b in data:
        factor = b ^ result.pop(0)
        result.append(0)
        for i, coef in enumerate(divisor):
            result[i] ^= gf_mul(coef, factor)
    return result


def rs_syndromes_ok(codewords, ec_len):
    for i in range(ec_len):
        s = 0
        for c in codewords:
            s = gf_mul(s, EXP[i]) ^ c
        if s:
            return False
    return True


# ---------- codificação ----------
def encode_data(text):
    payload = text.encode("utf-8")
    for version, (data_cw, ec_cw) in VERSIONS_M.items():
        if 4 + 8 + 8 * len(payload) <= data_cw * 8:
            break
    else:
        raise SystemExit(f"Texto longo demais para as versões 1-3 (nível M): {len(payload)} bytes")
    bits = [0, 1, 0, 0]  # modo byte
    bits += [(len(payload) >> i) & 1 for i in range(7, -1, -1)]
    for byte in payload:
        bits += [(byte >> i) & 1 for i in range(7, -1, -1)]
    capacity = data_cw * 8
    bits += [0] * min(4, capacity - len(bits))
    bits += [0] * (-len(bits) % 8)
    data = [int("".join(map(str, bits[i:i + 8])), 2) for i in range(0, len(bits), 8)]
    pad = [0xEC, 0x11]
    used = len(data)
    while len(data) < data_cw:
        data.append(pad[(len(data) - used) % 2])
    ec = rs_remainder(data, rs_divisor(ec_cw))
    return version, data + ec, ec_cw


def mask_bit(mask, x, y):
    return [
        (x + y) % 2 == 0,
        y % 2 == 0,
        x % 3 == 0,
        (x + y) % 3 == 0,
        (x // 3 + y // 2) % 2 == 0,
        x * y % 2 + x * y % 3 == 0,
        (x * y % 2 + x * y % 3) % 2 == 0,
        ((x + y) % 2 + x * y % 3) % 2 == 0,
    ][mask]


def format_bits(mask):
    data = ECL_M_FORMAT_BITS << 3 | mask
    rem = data
    for _ in range(10):
        rem = (rem << 1) ^ ((rem >> 9) * 0x537)
    return (data << 10 | rem) ^ 0x5412


def format_positions(size):
    """Posições (x, y) dos 15 bits de formato, nas duas cópias."""
    first = [(8, i) for i in range(6)] + [(8, 7), (8, 8), (7, 8)] + [(14 - i, 8) for i in range(9, 15)]
    second = [(size - 1 - i, 8) for i in range(8)] + [(8, size - 15 + i) for i in range(8, 15)]
    return first, second


def build(version, codewords, mask):
    size = 4 * version + 17
    m = [[False] * size for _ in range(size)]
    fn = [[False] * size for _ in range(size)]

    def setf(x, y, dark):
        m[y][x] = dark
        fn[y][x] = True

    for i in range(size):
        setf(6, i, i % 2 == 0)
        setf(i, 6, i % 2 == 0)
    for cx, cy in ((3, 3), (size - 4, 3), (3, size - 4)):
        for dy in range(-4, 5):
            for dx in range(-4, 5):
                xx, yy = cx + dx, cy + dy
                if 0 <= xx < size and 0 <= yy < size:
                    setf(xx, yy, max(abs(dx), abs(dy)) not in (2, 4))
    pos = ALIGNMENT[version]
    for i, ax in enumerate(pos):
        for j, ay in enumerate(pos):
            if (i == 0 and j == 0) or (i == 0 and j == len(pos) - 1) or (i == len(pos) - 1 and j == 0):
                continue
            for dy in range(-2, 3):
                for dx in range(-2, 3):
                    setf(ax + dx, ay + dy, max(abs(dx), abs(dy)) != 1)
    bits = format_bits(mask)
    first, second = format_positions(size)
    for i, (x, y) in enumerate(first):
        setf(x, y, (bits >> i) & 1 == 1)
    for i, (x, y) in enumerate(second):
        setf(x, y, (bits >> i) & 1 == 1)
    setf(8, size - 8, True)  # módulo escuro fixo

    order = placement_order(size, fn)
    total = len(codewords) * 8
    for i, (x, y) in enumerate(order):
        bit = i < total and (codewords[i >> 3] >> (7 - (i & 7))) & 1 == 1
        m[y][x] = bit != mask_bit(mask, x, y)
    return m, fn


def placement_order(size, fn):
    order = []
    right = size - 1
    while right >= 1:
        if right == 6:
            right = 5
        for vert in range(size):
            for j in range(2):
                x = right - j
                upward = ((right + 1) & 2) == 0
                y = size - 1 - vert if upward else vert
                if not fn[y][x]:
                    order.append((x, y))
        right -= 2
    return order


def penalty(m):
    size = len(m)
    score = 0
    lines = [row[:] for row in m] + [[m[y][x] for y in range(size)] for x in range(size)]
    for line in lines:
        run = 1
        for i in range(1, size + 1):
            if i < size and line[i] == line[i - 1]:
                run += 1
            else:
                if run >= 5:
                    score += 3 + run - 5
                run = 1
        s = "".join("1" if v else "0" for v in line)
        score += 40 * (s.count("10111010000") + s.count("00001011101"))
    for y in range(size - 1):
        for x in range(size - 1):
            if m[y][x] == m[y][x + 1] == m[y + 1][x] == m[y + 1][x + 1]:
                score += 3
    dark = sum(map(sum, m))
    score += 10 * (abs(dark * 100 // (size * size) - 50) // 5)
    return score


# ---------- leitura de volta (verificação) ----------
def decode(m, version, ec_len):
    size = len(m)
    first, second = format_positions(size)
    reads = []
    for positions in (first, second):
        reads.append(sum((1 << i) for i, (x, y) in enumerate(positions) if m[y][x]))
    if reads[0] != reads[1]:
        raise AssertionError("as duas cópias do formato divergem")
    mask = next(k for k in range(8) if format_bits(k) == reads[0])
    _, fn = build(version, [0] * sum(VERSIONS_M[version]), mask)
    bits = [m[y][x] != mask_bit(mask, x, y) for x, y in placement_order(size, fn)]
    total = sum(VERSIONS_M[version])
    codewords = [int("".join("1" if b else "0" for b in bits[i * 8:i * 8 + 8]), 2) for i in range(total)]
    if not rs_syndromes_ok(codewords, ec_len):
        raise AssertionError("síndrome Reed-Solomon diferente de zero")
    stream = "".join(f"{c:08b}" for c in codewords)
    if stream[:4] != "0100":
        raise AssertionError("modo diferente de byte")
    count = int(stream[4:12], 2)
    return bytes(int(stream[12 + 8 * i:20 + 8 * i], 2) for i in range(count)).decode("utf-8")


def to_svg(m, quiet=4, dark="#272727", light="#ffffff"):
    size = len(m) + 2 * quiet
    path = "".join(
        f"M{x + quiet} {y + quiet}h1v1h-1z"
        for y, row in enumerate(m) for x, v in enumerate(row) if v
    )
    return (
        f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {size} {size}" '
        f'shape-rendering="crispEdges"><rect width="{size}" height="{size}" fill="{light}"/>'
        f'<path fill="{dark}" d="{path}"/></svg>\n'
    )


def main(out, text):
    version, codewords, ec_len = encode_data(text)
    candidates = []
    for mask in range(8):
        m, _ = build(version, codewords, mask)
        candidates.append((penalty(m), mask, m))
    _, mask, m = min(candidates, key=lambda c: c[0])
    decoded = decode(m, version, ec_len)
    if decoded != text:
        raise SystemExit(f"Falha na verificação: lido {decoded!r}, esperado {text!r}")
    with open(out, "w", encoding="utf-8") as f:
        f.write(to_svg(m))
    print(f"{out}: versão {version}-M, máscara {mask}, verificado: {decoded}")


if __name__ == "__main__":
    if len(sys.argv) != 3:
        sys.exit(__doc__)
    main(sys.argv[1], sys.argv[2])
