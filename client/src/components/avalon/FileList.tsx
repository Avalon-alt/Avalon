import { Download, FileCode2, FileText, Table2 } from "lucide-react";
import type { FileView } from "@shared/avalon";
import { downloadFile } from "@/lib/api";
import { formatBytes } from "@/lib/format";

type FileListProps = {
  files: FileView[];
};

function FileIcon({ mime, filename }: { mime: string; filename: string }) {
  if (mime.includes("csv") || filename.endsWith(".csv") || filename.endsWith(".xlsx")) {
    return <Table2 className="h-4 w-4" strokeWidth={1.6} />;
  }
  if (filename.match(/\.(py|js|ts|json|sh)$/) || mime.includes("json")) {
    return <FileCode2 className="h-4 w-4" strokeWidth={1.6} />;
  }
  return <FileText className="h-4 w-4" strokeWidth={1.6} />;
}

export function FileList({ files }: FileListProps) {
  if (files.length === 0) return null;

  return (
    <section className="mt-4" aria-label="Files">
      <h3 className="eyebrow mb-2">Files</h3>
      <div className="flex flex-wrap gap-2">
        {files.map(file => (
          <button
            key={file.id}
            type="button"
            onClick={() => void downloadFile(file.id, file.filename)}
            className="group flex items-center gap-2.5 rounded-lg border border-line bg-card/90 px-3 py-2 transition-colors hover:border-pine/30 hover:bg-card"
          >
            <span className="flex h-7 w-7 items-center justify-center rounded-md bg-sage text-pine">
              <FileIcon mime={file.mime} filename={file.filename} />
            </span>
            <span className="min-w-0">
              <span className="block max-w-56 truncate font-display text-[11px] tracking-wide text-graphite">
                {file.filename}
              </span>
              <span className="block font-display text-[9.5px] uppercase tracking-[0.1em] text-muted-foreground/70">
                {formatBytes(file.size)}
              </span>
            </span>
            <Download
              className="ml-1 h-3.5 w-3.5 shrink-0 text-muted-foreground/50 transition-colors group-hover:text-pine"
              strokeWidth={1.6}
            />
          </button>
        ))}
      </div>
    </section>
  );
}
