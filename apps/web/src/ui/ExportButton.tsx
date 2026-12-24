import { MenuButton } from "./MenuButton";

/** One Export button that opens a menu of file formats: CSV or Excel. */
export function ExportButton({ onExport, title, "data-tour": tour }: { onExport: (format: "csv" | "xlsx") => void; title: string; "data-tour"?: string }) {
  return (
    <MenuButton
      icon="download"
      label="Export"
      title={title}
      data-tour={tour}
      items={[
        { label: "CSV", onSelect: () => onExport("csv") },
        { label: "Excel", onSelect: () => onExport("xlsx") },
      ]}
    />
  );
}
