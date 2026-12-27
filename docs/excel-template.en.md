# Excel Template Specification

ErCreator's Excel export (table definition workbook) is built from an Excel template (.xltx / .xlsx) containing `{{key}}` placeholders.
You can rewrite the template freely, and a workbook exported with your own template still reads back into ErCreator.

- 日本語版: [excel-template.md](excel-template.md)
- Supported formats: [Import / export](import-export.md) (Japanese)

## How it works

1. ErCreator reads the template and finds which key sits in which sheet, cell and column.
2. On export it writes the values there. The per-table sheet is copied once for each table.
3. The exported workbook carries the template's layout in a hidden sheet (`_ercreator`),
   so reading it back needs no settings such as "this column is the physical name".

Two default templates ship with the app: Japanese (`Templates/template.xltx`) and English (`Templates/template_en.xltx`).
The easiest way to make your own is to copy one of them and edit it.
You can save a copy anywhere you like (useful when the install folder is hard to reach, as with the Microsoft Store version):

- Desktop: "Save default…" next to "Excel template" in the settings window. The file type picks the Japanese or the
  English template. After saving, you can make it the template of the open file.
- CLI: `ercreator-cli template --out my-template.xltx [--lang en]`

## What round-trips

| Information | Where | Keys |
|---|---|---|
| Table name, logical name, schema | Per-table sheet, above the column table | `{{EntityName}}` (with schema), or `{{SchemaName}}` + `{{EntityNameWithoutSchema}}`; `{{Comment}}` |
| Table remarks | Same | `{{Remarks}}` |
| Columns | Per-table sheet, the row with `{{ColumnName}}` (one row per column) | `{{ColumnName}}` `{{Comment}}` `{{DomainName}}` `{{AllowNull}}` `{{PrimaryKeyNumber}}` `{{Desctiption}}` `{{BuiltInTypeName}}` / `{{TypeName}}` `{{Suffix1}}` `{{Suffix2}}` `{{DefaultValue}}` |
| Indexes | Per-table sheet, the row with `{{IndexName}}` (one row per index) | `{{IndexName}}` `{{IndexColumns}}` (column names separated by `,`) `{{IndexUnique}}` (○) `{{IndexWhere}}` |
| Relationships | Relationship list sheet | `{{RelationName}}` `{{ParentEntity}}` `{{ParentColumns}}` `{{ChildEntity}}` `{{ChildColumns}}` `{{ParentCardinality}}` `{{ChildCardinality}}` `{{ForeignKey}}` (○) `{{RelationOnDelete}}` `{{RelationOnUpdate}}` `{{RelationCondition}}` `{{RelationRemarks}}` |
| Domains | Domain sheet, the row with `{{TypeName}}` | `{{TypeName}}` `{{BuiltInTypeName}}` `{{Suffix1}}` `{{Suffix2}}` `{{DefaultValue}}` `{{CodesText}}` (values: `1:Accepted, 2:Shipped`) |
| Common column templates, log table settings | Added automatically on export (the "Settings" sheet, above each column table, and the ■Log table block below it) | Nothing to write in the template |

- `{{no}}` is the running number of a repeated row.
- Cardinality is one of `One`, `ZeroOrOne`, `ZeroOrMore`, `OneOrMore`.
- In the ○ columns, reading back treats ○ / TRUE / 1 / yes and similar values as "on".
- The table list and column list sheets are for reading only; import does not use them.

Pages, positions, text boxes and shortcuts are not written to Excel. Reading back into an existing diagram
keeps its layout and places only new tables automatically.

## Example: how a per-table sheet is written and read

The "Entity" sheet of the default English template looks like this:

| Row | A | B | C | D | E | F | … |
|---|---|---|---|---|---|---|---|
| 2 | | Schema | `{{SchemaName}}` | | Remarks | `{{Remarks}}` | |
| 3 | | Logical table name | `{{Comment}}` | | | | |
| 4 | | Physical table name | `{{EntityNameWithoutSchema}}` | | | | |
| 6 | Columns | | | | | | |
| 7 | No. | Logical name | Physical name | Domain | Nullable | Primary key | … |
| **8** | `{{no}}` | `{{Comment}}` | `{{ColumnName}}` | `{{DomainName}}` | `{{AllowNull}}` | `{{PrimaryKeyNumber}}` | … |
| 11 | Indexes | | | | | | |
| 12 | No. | Index name | Columns | Unique | Condition (WHERE) | | |
| **13** | `{{no}}` | `{{IndexName}}` | `{{IndexColumns}}` | `{{IndexUnique}}` | `{{IndexWhere}}` | | |

ErCreator takes three things from this sheet:

- **The column row**: the row with `{{ColumnName}}` (row 8). The keys on that row give the column of each field
  (logical name in B, physical name in C, …).
- **The index row**: the row with `{{IndexName}}` (row 13). The keys on that row give the column of each index field.
- **The index markers**: the heading row right above the index row (row 12: "No.", "Index name", …), and the first
  row with text below the column row (row 11: "Indexes").

Keys above the column row (rows 2–4) are single values for the table (name, remarks and so on).

**Export**: row 8 is repeated, by inserting rows, once per column. With three columns, rows 8–10 hold the columns
and everything from row 11 moves down. The index row is repeated once per index in the same way.

```
 8  1 | Customer ID | id    | …      ← columns (now three rows)
 9  2 | Name        | name  | …
10  3 | Email       | email | …
11–12 (empty)                        ← the old empty rows 9–10
13  Indexes                          ← the old row 11
14  No. | Index name | Columns | …   ← the marker heading row
15  1   | ix_email   | email   | ○   ← an index
```

**Reading back**: the index table moves with the number of columns, so it is not read from a fixed row.

1. From the column row (row 8) down, each row is read as a column. Rows with neither a physical nor a logical name are skipped.
2. It looks further down for a row with the same texts as row 12 ("No.", "Index name", "Columns", … in the same
   columns). When found, reading columns stops before that row and before the "Indexes" row above it.
3. From the row after that heading, rows are read as indexes until a row with neither an index name nor columns.

So if you change the texts of the heading row (row 12) in your template, the exported workbook is searched for your
texts (the layout is embedded in the exported workbook, so it reads back as is). But if you change the heading texts in
an exported workbook, the index table is not found, and the index rows are read as columns.

### List sheets (table list, column list)

The table list has one row per table; the column list has one row per column of every table.
Both only repeat their `{{EntityName}}` row on export. They are **for reading only** and import does not use them
(import reads the per-table sheets, the domain sheet and the relationship list).
In the column list, the table's logical name is `{{Comment}}` and the column's logical name is `{{ColumnComment}}`.
There is no index list sheet: indexes are written only on the per-table sheets.

## Template rules

Sheets are recognised by their placeholders, not by their names, so a sheet can have any name in any language.

| Sheet | How it is recognised |
|---|---|
| Per-table sheet | Has a `{{ColumnName}}` row with `{{EntityName}}` (or `{{EntityNameWithoutSchema}}`) above it. If several sheets qualify, one named "エンティティ" or "Entity" wins. |
| Domains | Has a `{{TypeName}}` row |
| Table list | Has an `{{EntityName}}` row without `{{ColumnName}}` on the same row |
| Column list | Has `{{EntityName}}` and `{{ColumnName}}` on the same row |
| Relationship list | Has `{{ParentEntity}}` / `{{ChildEntity}}` |

Sheets that are none of these (a cover, a revision history or any sheet the project needs) stay in the output as they are.
The per-table sheets go where the template has its per-table sheet, in table order, so sheets placed before it in the
template come before them and sheets placed after it come after. The exported workbook opens on the table list (or on the
first table sheet when there is none).
| Indexes (on their own sheet) | Has an `{{IndexName}}` row and no `{{ColumnName}}`. Like the per-table sheet it is copied once per table (named "<table sheet name>_<this sheet's name>"). |
| Types (hidden) | Has no placeholders, so it is found by the name "型" or "Types" |

Other rules:

- `{{ColumnName}}` and a table name (`{{EntityName}}` or `{{EntityNameWithoutSchema}}`) are required.
- Put single keys such as the table name and remarks above the column table. Anything below it is not exported.
- Put the index row below the column table or on a sheet of its own (see the table above), with one heading row directly above it.
  On a sheet of its own, put `{{EntityName}}` above the index row so that reading back knows which table the indexes belong to
  (it can be left out if you only use per-table export).
  The index table moves down as the number of columns grows, so import finds it by that heading row.
- Every sheet except the per-table sheet is optional. A missing sheet is not exported and its information is not read back
  (for example, reading back a workbook exported without a relationship list leaves the existing relationships alone).
- Keys accept options such as formulas, as in `{{BuiltInTypeName;formula=...}}`. See the default templates for the syntax.

When you choose a template, anything that breaks these rules is shown as a warning.

### Keys for items the default template does not show

These keys are not model properties: ErCreator works their values out on export. Put them in a custom template to show them; they are read back as well.

| Key | Where | Value written | Read back |
|---|---|---|---|
| `{{Tag:key}}` | Header of the per-table sheet and the table list (table tags); column row and column list (column tags) | The value of the tag "key=value" (several with the same key: joined with ", ") | Added as tags |
| `{{Tags}}` | Same | Every tag (`key=value, value, ...`) | Added as tags |
| `{{HasTag:name}}` | Same | `○` when there is a tag named name (a tag with that key, or a label tag of that text), blank otherwise. For example `{{HasTag:論理削除}}` (logical delete) | `○`: the label tag name is added |
| `{{UniqueKeyNo}}` | Column row, column list | The numbers of the unique indexes holding the column (`1`, `1,2`), in the order of the table's unique indexes | Only when the template has no index table: the columns with the same number make one unique index (named `<table>_uk<number>`) |
| `{{PrimaryKeyMark}}` | Column row, column list | `○` for a primary key column (instead of the number of `{{PrimaryKeyNumber}}`) | Without `{{PrimaryKeyNumber}}`: the marked columns become primary key 1, 2, ... from the top |
| `{{IndexColumn1}}`, `{{IndexColumn2}}`, ... | Index row | One index column per cell. Columns past the last numbered cell continue in the cells to its right (in its format) | The numbered cells, then the non-empty cells to the right, in order |
| `{{Log}}` | Column row | The log cell (blank = copied / `-` = excluded / `→name`). Shown for tables without a log setting too (blank) | Read as the log column |
| `{{LogOnly}}` | Column row, column list | `○` on a row of the log side (a log-only column, or the log-side row of a renamed column, see below), blank for the table's own columns | The marked rows are read as log-only columns (log-side rows of renamed columns are skipped) |

- Table tags are set with "Tag" in the table editor of the canvas (next to "Entity color" and "Draft (disabled)"). For `{{HasTag:x}}`, a label tag `x` and a tag `x=...` count the same. The text in place of `○` follows the file setting (the true text).
- Table tags are read back from the header of the per-table sheet (not from the table list).
- With `{{Log}}` in the template, no "Log" column is added right of the column table (the log block is still written).
- Log-only columns (columns only the log table has, such as a log ID or the time of the change) are listed before or after the table's own columns, as each column's "Position" says (Leading / Trailing, chosen in the log template or the log tab; the same order as the log table), as ordinary rows of the column table marked `○` in a "Log only" column. The column list sheet lists them the same way. With `{{LogOnly}}` in the template, the mark goes to that cell and no "Log only" column is added.
  - On import, a table's own log-only column gets its position from where its row is (before or after the table's columns). Workbooks exported before 2.7.7 listed every log-only row after the table's columns, so there the row says nothing: those columns are read as leading. The "Log-only columns" tables of the "Settings" sheet and of the ■Log table block have a "Position" column (blank = leading).
  - With "On Excel export, also list a column renamed for the log as a row of its own for the log side" on in the settings window, a column renamed on the log side (`→name` / `→:logical`) is followed by a row with its log-side names (a primary key column is preceded by it instead, next to the log's own leading key rows), marked `○` in the "Log only" column (saved in the .ermlx as `FilePolicies.IsExcelLogRenamedRows`). Off (the default) keeps the rename in the "Log" cell of the column's row only. Import reads the rename from that cell and skips the log-side row.
  - A table that uses the log template shows the template's log-only columns for reference (not while its log is off). On import the template (the "Settings" sheet) counts and these rows are not read.
  - A table's own log-only columns are written even while its log is off, and read back as that table's log-only columns.
  - With "On Excel export, put the log-only columns in the log table block below the column table instead of in it" on in the settings window, they are written in the earlier layout (a "Log-only columns" table in the ■Log table block; saved in the .ermlx as `FilePolicies.IsExcelLogColumnsInBlock`, so the CLI export follows it too). Import reads both layouts.
- How unique keys are entered and stored does not change: `{{UniqueKeyNo}}` is a way of showing the unique indexes as numbers.
- On the header of the per-table sheet, a key inside a merged cell (other than its top-left cell) is not used.

### Yes/no values

Every yes/no item — null allowed (`{{AllowNull}}`), unique (`{{IndexUnique}}`), FK (`{{ForeignKey}}`), `{{PrimaryKeyMark}}`, `{{IsIdentity}}` ... —
is written the same way: when true, the text of the file setting "Excel export: text for true" (`FilePolicies.ExcelTrueText` in the .ermlx,
`○` when empty); when false, a blank cell. The same goes for the "Common" column and the log table / common column template fields.

Import reads back the text used on export (it is stored in the workbook), and also `○`, `TRUE`, `1`, `はい` ... typed by hand as true
(`×`, `FALSE`, `0`, `いいえ` and blank are false).

## Choosing the template (per file)

- Desktop: choose it under "Excel template" in the settings window.
  It is saved in the .ermlx as a path relative to the .ermlx (with `/` separators), so if you keep the template in Git
  next to the .ermlx, it works on everyone's machine.
- CLI: `ercreator-cli export --in model.ermlx --format excel --out model.xlsx --template my.xltx`.
  Without `--template`, the template saved in the .ermlx is used, and without that, the default template.

When no template is set, the Japanese or English default template is used to match the UI language.

The export auto-fits the columns of the list sheets and widens columns holding long text. When a custom template sets its own
column widths, turn on "Do not adjust column widths on Excel export (keep the template's widths)" in the settings window to keep them
(saved in the .ermlx as `FilePolicies.IsExcelKeepColumnWidths`, so the CLI export follows it too).

Formulas (the domain column lookups and the template's own formulas) are saved without values by default and computed when the
workbook is opened in Excel. For tools and viewers other than Excel that read the values, turn on "On Excel export, compute the formulas
before saving and store their values too" in the settings window (saved as `FilePolicies.IsExcelEvaluateFormulas`; slower on large models).

A key with no value (no matching tag, not in a unique key ...) leaves the cell empty, not an empty string.

## Reading back

- A workbook exported by ErCreator uses its embedded layout, so the cell positions in the import window are filled in automatically.
- For a workbook without it (older exports or hand-made sheets), choose a template with "Set from template…" in the import window
  to fill in the cell positions. If the .ermlx has a template set, it is used from the start.
- CLI: `ercreator-cli convert --from-excel model.xlsx --out model.ermlx`
- To read back the folder of a per-table export, see [Per-table export](#per-table-export).
- Reading back into an existing diagram:
  - Remarks and indexes are overwritten only when the workbook has those fields.
  - Relationships are synchronised only when the workbook has a relationship list. They are matched by parent, child and name
    (the child columns when there is no name): a match is updated, otherwise the relationship is added to the page that holds the
    child table. When the parent is on another page, it is connected to the parent's shortcut on the child's page; with no shortcut
    either, it is not added and a warning is shown.
    A relationship between two tables in the workbook that is no longer in the list is deleted.

## Per-table export

Besides one workbook with every table, you can export **one workbook per table**.
This suits reviewing table by table, or seeing in Git only the tables that changed.

- Desktop: "Export" → "Excel format (one file per table)", then choose the output folder.
- CLI: `ercreator-cli export --in model.ermlx --format excel --per-table --out ./tables`

The folder gets these files:

| File | Contents |
|---|---|
| `<physical name>_<logical name>.xlsx` (e.g. `sales.orders_Orders.xlsx`) | That table's column sheet and its index sheet. The file name already says which table, so the sheets keep the template's sheet names ("Entity" and "Indexes" with the default English template). Domain types, lengths and defaults are written as values, not as formulas looking up the domain sheet. A table without a logical name gets `<physical name>.xlsx`. |
| `_common.xlsx` | What spans tables: domains, types, the relationship list, the table list (with links to each table's file), the column list, and the "Settings" sheet (common column templates, log tables) |

- The template is the same one as for the single workbook, and custom templates work too (for export and for reading back).
  Its per-table sheet goes into the table files and its other sheets into `_common.xlsx`.
- When the template has the index table below the column table, export moves the index table to a sheet of its own,
  under a copy of the table header (what is above the column table). The template file itself is not changed.
  A template that already has its indexes on a sheet of their own (see [Template rules](#template-rules)) is used as is.
- Characters not allowed in file names become `_`; names that would clash get `_1` and so on.
- Exporting again into the same folder deletes the files of tables that no longer exist. Only files written by a
  per-table export are deleted; other files (including a single-workbook export) are left alone.

**Reading back**

- Desktop: choose a folder with "Import from Excel (folder)", or several files with "Import from Excel".
- CLI: `ercreator-cli convert --from-excel ./tables --out model.ermlx` (pass the folder to `--from-excel`)

The chosen files are read together as one model.

- You may choose only some of the table files. Only those tables are read back into the existing diagram.
- Without `_common.xlsx`, relationships are not changed (the diagram keeps its relationships), and domains are
  rebuilt from the type values written in the table files.
- With `_common.xlsx` and only some tables, only the relationships between the chosen tables are read.

## CRUD workbook

The saved features ("Tools ▾ > CRUD matrix / ER by feature" on the canvas) are exported to a workbook of their own, apart from the definition workbook:
"Export → CRUD matrix (Excel)" in the desktop app, "Export to Excel" in the CRUD matrix view, or `export --format crud --out crud.xlsx` in the CLI (`--lang en` for English).

| Sheet | Content | Imported |
|---|---|---|
| By table | For each table, how many features do C/R/U/D, and what is missing (no create, no read, no update, no delete, unused) | no |
| Detail (import) | One row per feature and table, one cell each for C, R, U and D. **The sheet to edit** (green tab) | **yes** |
| CRUD matrix | All features by all tables; four columns (C, R, U, D) per item | no |
| CRUD matrix_(category) | When features have a category: a matrix for each, with only the tables its features use | no |

- All sheets but the detail are formulas and follow it. When rows added to the detail have a feature or table the matrices lack, a notice says so at the top (rows and columns are not added: import, then export again).
- A very large matrix is written as values instead of formulas, which is noted at the top of the sheet.
- The more numerous of features and tables go down. `FilePolicies.CrudExcelRows` ("Excel rows" on screen, `--rows` in the CLI) = `feature` / `table` fixes it.
- A matrix of one category can seem to lack operations that a feature of another category does. Check for omissions on "By table".

### Import

Choose the workbook in "Import from Excel" (desktop), "Import from Excel" in the CRUD matrix view, or run `import-crud --in model.ermlx --from crud.xlsx`.

- Only the detail is read. Features of the same name are replaced, those not in the workbook stay (delete features on screen).
- In the C/R/U/D cells `○` `✓` `TRUE` `1` (any number but 0) `yes` `on` `ok` `はい` and the like, or the letter of the column (`C` in column C), mean yes; blank, `×` `x` `-` `0` `FALSE` `no` and the like mean no. Any other text counts as no, with a warning.
- Tables are looked up by physical name, or by logical name when that cell is blank.
- Cells typed over on the other sheets are not imported (a warning tells how many).
- Renamed sheets and moved columns are fine: they are found by names given to the heading cells.

### Template

Save the built-in template with "Save default…" at "Excel template: CRUD matrix" in the settings, or `template --crud --lang en --out crud_template.xltx`.
Change headings, colors, widths, conditional formats and sheet names, and set it as `FilePolicies.CrudExcelTemplatePath`. The ○ is the "text for true" (`ExcelTrueText`).

A sheet is recognised by cells that hold just a tag. The detail is required; the summary and the matrix may be left out.

| Sheet | Recognised by | Tags |
|---|---|---|
| Detail | `{{Feature}}` | `{{Category}}` `{{Feature}}`★ `{{Remarks}}` `{{Comment}}` `{{EntityName}}`★ `{{C}}`★ `{{R}}`★ `{{U}}`★ `{{D}}`★ (in one row, headings right above) |
| Summary | `{{CountC}}` | `{{Comment}}` `{{EntityName}}`★ `{{CountC}}` `{{CountR}}` `{{CountU}}` `{{CountD}}` `{{Finding}}` |
| Matrix | `{{RowName}}` | `{{RowName}}`★ `{{RowComment}}` `{{RowTitle}}` `{{RowCommentTitle}}` `{{ColumnName}}`★ `{{ColumnComment}}` `{{C}}`★ `{{R}}`★ `{{U}}`★ `{{D}}`★ |

★ = required. The summary and the matrix also take `{{Title}}` and `{{Notice}}` (shown when rows are missing from the sheet) anywhere.
The columns `{{C}}` to `{{D}}` of the matrix are repeated to the right as a group, so leave the space to their right empty.

## Language

- Headings the exporter writes itself (the "Settings" sheet, ■Log table, the log column, common column templates and so on) follow the UI language.
  The CLI writes English with `--lang en` (the default is Japanese).
- Reading back accepts headings in both Japanese and English, so a workbook exported with a Japanese UI reads back with an English UI, and the other way round.
- Template warnings are currently in Japanese only.

## Timing log of an export

When an export is slow, a timing log shows where the time went. It holds only the time each step took and counts
(tables, rows, the template's sheets, formulas and so on): no table, column, sheet or file name, no path and no cell text,
so it can be sent as it is.

- Desktop: every Excel export overwrites `%LOCALAPPDATA%\ErCreator\logs\excel-export-trace.txt` (the last export only).
- CLI: `ercreator-cli export --in model.ermlx --format excel --out out.xlsx --trace trace.txt` (without a file name, to standard error).
