import pdfMake from "pdfmake/build/pdfmake.min.js";
import pdfFonts from "pdfmake/build/vfs_fonts.js";
import { billingStatus, dateText, markedDateText } from "./billingReport";

pdfMake.addVirtualFileSystem(pdfFonts);

const columnHeadings = [
  "O‘quvchi",
  "To‘lov muddati",
  "«Berdi» deb belgilangan sana",
  "Keyingi to‘lov muddati",
  "Holat",
];

export function downloadBillingReport({ groups, studentCount }, { admin, statusLabel, reportDay }) {
  const title = "Moliya hisoboti";
  return pdfMake.createPdf({
    info: { title },
    pageSize: "A4",
    pageMargins: [36, 36, 36, 36],
    defaultStyle: { font: "Roboto", fontSize: 10, color: "#202124" },
    footer: (page, count) => ({
      text: `${page} / ${count}`,
      alignment: "right",
      margin: [36, 10, 36, 0],
      color: "#60646c",
      fontSize: 9,
    }),
    content: [
      { text: title, bold: true, fontSize: 20, margin: [0, 0, 0, 6] },
      { text: `${dateText(reportDay)}  ·  ${statusLabel}`, color: "#60646c" },
      { text: `Jami ${studentCount} nafar o‘quvchi`, bold: true, margin: [0, 6, 0, 2] },
      ...groups.map((group) => ({
        layout: "lightHorizontalLines",
        margin: [0, 12, 0, 0],
        table: {
          headerRows: 2,
          keepWithHeaderRows: 1,
          dontBreakRows: true,
          widths: ["*", 70, 92, 76, 90],
          body: [
            [{
              text: `${group.groupName}${admin ? ` (${group.teacherName})` : ""}  ·  ${group.studentCount} nafar o‘quvchi`,
              colSpan: 5,
              bold: true,
              fontSize: 12,
              margin: [0, 4, 0, 4],
            }, "", "", "", ""],
            columnHeadings.map((text) => ({ text, bold: true, fillColor: "#f3f4f6" })),
            ...group.rows.map((row) => [
              row.studentName,
              dateText(row.dueDate),
              markedDateText(row),
              dateText(row.nextDueDate),
              billingStatus(row),
            ]),
          ],
        },
      })),
    ],
  }).download(`Moliya-${reportDay}.pdf`);
}
