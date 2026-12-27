function csvRows() {
  const statusOf = (student, cls) =>
    (typeIn(saved.cells, cellKey(student.id, cls.id)) || emptyStatus(cls)).toLowerCase();
  return [
    ['ID', 'Name', ...saved.classes.map((cls) => `${cls.name} (${cls.date})`)],
    ...saved.students.map((student) => [
      student.id,
      student.name,
      ...saved.classes.map((cls) => statusOf(student, cls)),
    ]),
  ];
}

function csvName() {
  const course = saved.course.name.replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '').slice(0, 40);
  return `attendance-${course}-${saved.today}.csv`;
}

function openExport() {
  fillTable(byId('export-table'), csvRows());
  byId('export-name').textContent = csvName();
  byId('export-note').hidden = unsaved === 0;
  byId('export-note').textContent = 'Unsaved changes are not included. Submit first to include them.';
  byId('export-box').showModal();
}

function exportCsv() {
  const quote = (text) => (/[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text);
  const text = csvRows().map((row) => `${row.map(quote).join(',')}\r\n`).join('');
  const link = make('a');
  link.href = URL.createObjectURL(new Blob(['\ufeff', text], { type: 'text/csv' }));
  link.download = csvName();
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 10000);
  byId('export-box').close();
}

byId('export').addEventListener('click', openExport);
byId('export-save').addEventListener('click', exportCsv);
