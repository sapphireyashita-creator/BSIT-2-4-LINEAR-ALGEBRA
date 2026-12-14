import re

from sympy import Matrix, Rational

MAX_DIM = 8
MAX_LEN = 20

ENTRY_RE = re.compile(r"^[+-]?(\d+\.?\d*|\.\d+)(/[+-]?(\d+\.?\d*|\.\d+))?$")

FREE_NAMES = ["t", "s", "u", "v", "w"]

def parse_matrix(raw):
    
    if not isinstance(raw, list) or not 1 <= len(raw) <= MAX_DIM:
        raise ValueError("MATRIX NEEDS 1 TO 8 ROWS")

    width = None
    out = []
    for row in raw:
        if not isinstance(row, list) or not 1 <= len(row) <= MAX_DIM:
            raise ValueError("MATRIX NEEDS 1 TO 8 COLUMNS")
        if width is None:
            width = len(row)
        elif len(row) != width:
            raise ValueError("ROWS MUST BE EQUAL LENGTH")

        parsed = []
        for cell in row:
            text = str(cell).strip()
            if not text or len(text) > MAX_LEN or not ENTRY_RE.fullmatch(text):
                raise ValueError("INVALID ENTRY")
            try:
                value = Rational(text)      # "0.5" -> 1/2, "3" -> 3, "1/2" -> 1/2
            except (TypeError, ValueError, ZeroDivisionError):
                raise ValueError("INVALID ENTRY")
            if not value.is_Rational:
                raise ValueError("INVALID ENTRY")
            parsed.append(value)
        out.append(parsed)
    return out


def _op_html(sub, arg=None):
    label = f"E<sub>{sub}</sub>" + (f"({arg})" if arg is not None else "")
    return f'<span class="op-symbol">{label}</span><span class="op-arrow">&rarr;</span>'


def _fmt(row):
    return "[" + ", ".join(str(x) for x in row) + "]"


def _combo(i, k, j):
    if k < 0:
        return f"R{i} ← R{i} − {-k}·R{j}"
    return f"R{i} ← R{i} + {k}·R{j}"


def _rref_with_steps(matrix):
    A = [row[:] for row in matrix]
    rows, cols = len(A), len(A[0])
    steps = []

    def snapshot():
        return [[str(x) for x in row] for row in A]

    def add_step(subtitle, op_html, detail):
        steps.append({
            "title": f"STEP {len(steps) + 1}",
            "subtitle": subtitle,
            "opHtml": op_html,
            "detail": detail,
            "matrix": snapshot(),
        })

    pivot_row = 0
    for col in range(cols):
        if pivot_row >= rows:
            break

        sel = next((r for r in range(pivot_row, rows) if A[r][col] != 0), None)
        if sel is None:
            continue

        if sel != pivot_row:
            i, j = pivot_row + 1, sel + 1
            old_i, old_j = A[pivot_row][:], A[sel][:]
            A[sel], A[pivot_row] = A[pivot_row], A[sel]
            add_step(f"SWAP ROW {i} AND ROW {j}", _op_html(f"{i}{j}"), [
                f"Operation: R{i} ↔ R{j}",
                f"Column {col + 1} has a 0 in row {i} but a nonzero entry in row {j}, "
                f"so we swap the two rows to get a pivot.",
                f"Before: R{i} = {_fmt(old_i)}, R{j} = {_fmt(old_j)}",
                f"After: R{i} = {_fmt(A[pivot_row])}, R{j} = {_fmt(A[sel])}",
            ])

        pv = A[pivot_row][col]
        if pv != 1:
            k = 1 / pv
            i = pivot_row + 1
            old = A[pivot_row][:]
            A[pivot_row] = [x * k for x in A[pivot_row]]
            add_step(f"MULTIPLY ROW {i} BY {k}", _op_html(i, k), [
                f"Operation: R{i} ← ({k})·R{i}",
                f"The pivot in row {i}, column {col + 1} is {pv}. "
                f"Multiplying the row by {k} (its reciprocal) makes the pivot 1.",
                f"Before: R{i} = {_fmt(old)}",
                f"After: R{i} = {_fmt(A[pivot_row])}",
            ])

        for r in range(rows):
            if r != pivot_row and A[r][col] != 0:
                k = -A[r][col]
                i, j = r + 1, pivot_row + 1
                old_i = A[r][:]
                scaled = [k * x for x in A[pivot_row]]
                A[r] = [a + s for a, s in zip(A[r], scaled)]
                add_step(f"ADD {k} x ROW {j} TO ROW {i}", _op_html(f"{i}{j}", k), [
                    f"Operation: {_combo(i, k, j)}",
                    f"Goal: make the entry in row {i}, column {col + 1} equal to 0 "
                    f"(it was {-k}).",
                    f"({k})·R{j} = {_fmt(scaled)}",
                    f"New R{i} = {_fmt(old_i)} + {_fmt(scaled)} = {_fmt(A[r])}",
                ])

        pivot_row += 1

    return steps

def _coef(c):
    c = abs(c)
    if c == 1:
        return ""
    return f"({c})" if c.q != 1 else str(c)


def _expr(const, terms):
    parts = []
    if const != 0 or not terms:
        parts.append(str(const))
    for coef, name in terms:
        body = f"{_coef(coef)}{name}"
        if not parts:
            parts.append(("-" if coef < 0 else "") + body)
        else:
            parts.append(f" {'-' if coef < 0 else '+'} {body}")
    return "".join(parts)


def _solve_system(final, pivots, n):

    if n in pivots:
        row = list(pivots).index(n) + 1
        return {
            "status": "none",
            "headline": "NO SOLUTION",
            "lines": [
                f"Row {row} says 0 = 1, which is impossible.",
                "The equations contradict each other.",
            ],
        }

    pivot_cols = list(pivots)
    free_cols = [c for c in range(n) if c not in pivot_cols]

    if not free_cols:
        lines = [f"x{c + 1} = {final[r, n]}" for r, c in enumerate(pivot_cols)]
        return {"status": "unique", "headline": "UNIQUE SOLUTION", "lines": lines}

    names = {
        c: (FREE_NAMES[i] if i < len(FREE_NAMES) else f"t{i + 1}")
        for i, c in enumerate(free_cols)
    }
    lines = []
    for var in range(n):
        if var in names:
            lines.append(f"x{var + 1} = {names[var]}   (free)")
        else:
            r = pivot_cols.index(var)
            terms = [(-final[r, f], names[f]) for f in free_cols if final[r, f] != 0]
            lines.append(f"x{var + 1} = {_expr(final[r, n], terms)}")

    used = ", ".join(names[c] for c in free_cols)
    lines.append(f"{used} can be any real number.")
    return {
        "status": "infinite",
        "headline": "INFINITELY MANY SOLUTIONS",
        "lines": lines,
    }


def calculate_rref(raw_matrix, augmented=False):
    matrix = parse_matrix(raw_matrix)
    if augmented and len(matrix[0]) < 2:
        raise ValueError("NEED 2+ COLUMNS")

    steps = _rref_with_steps(matrix)

    final, pivots = Matrix(matrix).rref()

    result = {
        "steps": steps,
        "rref": [[str(x) for x in row] for row in final.tolist()],
    }
    if augmented:
        result["system"] = _solve_system(final, tuple(pivots), len(matrix[0]) - 1)
    return result