# Formula Reference (2.0)

Formulas start with `=` and are case-insensitive.

## Operators

| Operator | Meaning | Example |
|---|---|---|
| `+ - * / ^ %` | Arithmetic (`^` is power, right-associative) | `=(A1+B1)*2^3` |
| `= <> < <= > >=` | Comparisons | `=A1>=10` |
| `&` | Text concatenation | `="Total: "&SUM(A1:A9)` |
| `A1`, `A1:C10` | Cell / range | `=SUM(A1:C10)` |
| `Sheet2!A1`, `'My Sheet'!A1` | Cross-sheet reference | `=Sheet2!A1*2` |

## Functions

### Aggregates
`SUM`, `AVERAGE`, `COUNT` (numeric), `COUNTA` (non-empty), `MIN`, `MAX`, `PRODUCT`, `MEDIAN` — over ranges and/or values: `=AVERAGE(B1:B20)`.

### Conditional aggregates
- `=COUNTIF(A1:A10,">5")` — criteria: `">5"`, `"<=10"`, `"Feb"`, `"F*"` (wildcards), `42`
- `=SUMIF(B1:B10,"Feb",C1:C10)` — sum a different range
- `=AVERAGEIF(A1:A10,">=20")`

### Lookup
- `=VLOOKUP("Feb",A1:D7,4,FALSE)` — exact match (default)
- `=VLOOKUP(18,A1:C3,3,TRUE)` — approximate match on sorted data
- Miss → `#N/A`; column out of range → `#REF!`

### Logic
`IF(cond, then, else)`, `IFERROR(value, fallback)`, `AND(...)`, `OR(...)`, `NOT(x)`, `TRUE`, `FALSE`.

### Math
`ROUND(n, places)`, `ABS`, `POWER(base, exp)`, `SQRT`, `INT`, `MOD(a, b)`.

### Text
`UPPER`, `LOWER`, `TRIM`, `LEN`, `CONCAT(...)`, `LEFT(text, n)`, `RIGHT(text, n)`, `MID(text, start, n)`, `VALUE("$1,234.5")`, `TEXT(0.256,"0.0%")`, `TEXT(1234.5,"$#,##0.00")`.

### Date/time
`TODAY()` → `YYYY-MM-DD`, `NOW()` → timestamp.

## Errors

| Code | Meaning |
|---|---|
| `#DIV/0!` | Division by zero / average of nothing |
| `#NAME?` | Unknown function or name |
| `#REF!` | Bad reference or missing sheet |
| `#VALUE!` | Wrong type (e.g. text in arithmetic) |
| `#NUM!` | Invalid number (e.g. `SQRT(-1)`) |
| `#N/A` | Lookup found nothing |
| `#CIRC!` | Circular reference |

Wrap risky formulas in `IFERROR(..., fallback)`.

## 1.5 compatibility

Every Ingrid 1.5 formula (`SUM`…`TODAY`/`NOW`, ranges, `IF`, `CONCAT`) works unchanged in 2.0.
