import { useState, useRef } from 'react';
import { Upload, CheckCircle2, FileSpreadsheet, RefreshCw } from 'lucide-react';
import { toast } from 'sonner';
import { parseDispatchCsv, type ParsedCsvResult } from '../../utils/csvParser';

interface CsvDropzoneBarProps {
  loadedFileName: string | null;
  loadedItemCount: number;
  onCsvParsed: (result: ParsedCsvResult, fileName: string) => void;
  defaultIvaTasa?: number;
}

export const CsvDropzoneBar = ({
  loadedFileName,
  loadedItemCount,
  onCsvParsed,
  defaultIvaTasa = 21,
}: CsvDropzoneBarProps) => {
  const [isDragging, setIsDragging] = useState(false);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const processFile = (file: File) => {
    const reader = new FileReader();
    reader.onload = (evt) => {
      const text = (evt.target?.result as string) || '';
      const parsed = parseDispatchCsv(text, defaultIvaTasa);
      if (!parsed) {
        toast.error('El archivo CSV está vacío o no tiene el formato esperado');
        return;
      }
      onCsvParsed(parsed, file.name);
    };
    reader.readAsText(file);
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      processFile(file);
    }
    e.target.value = '';
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) {
      processFile(file);
    }
  };

  if (loadedFileName) {
    return (
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setIsDragging(true);
        }}
        onDragLeave={() => setIsDragging(false)}
        onDrop={handleDrop}
        className={`rounded-lg border-2 px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 transition-all ${
          isDragging
            ? 'border-blue-500 bg-blue-50'
            : 'border-emerald-300 bg-emerald-50/70'
        }`}
      >
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-10 h-10 rounded-full bg-emerald-600 text-white flex items-center justify-center shrink-0">
            <CheckCircle2 size={22} />
          </div>
          <div className="min-w-0">
            <p className="text-base font-extrabold text-emerald-950 truncate">
              Archivo cargado: {loadedFileName}
            </p>
            <p className="text-sm font-medium text-emerald-800">
              {loadedItemCount} {loadedItemCount === 1 ? 'artículo cargado' : 'artículos cargados'} — ahora solo completá los precios abajo
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          className="bg-white hover:bg-emerald-100 text-emerald-900 border border-emerald-300 px-4 py-2.5 rounded-md font-bold text-sm flex items-center justify-center gap-2 shrink-0 cursor-pointer transition-colors"
        >
          <RefreshCw size={16} />
          Cambiar CSV
        </button>

        <input
          ref={inputRef}
          type="file"
          accept=".csv"
          className="hidden"
          onChange={handleFileChange}
        />
      </div>
    );
  }

  return (
    <div
      onClick={() => inputRef.current?.click()}
      onDragOver={(e) => {
        e.preventDefault();
        setIsDragging(true);
      }}
      onDragLeave={() => setIsDragging(false)}
      onDrop={handleDrop}
      className={`rounded-lg border-2 border-dashed p-5 sm:p-6 cursor-pointer transition-all flex flex-col sm:flex-row items-center justify-between gap-4 ${
        isDragging
          ? 'border-blue-600 bg-blue-50 scale-[1.005]'
          : 'border-blue-300 bg-blue-50/50 hover:bg-blue-50 hover:border-blue-500'
      }`}
    >
      <div className="flex items-center gap-4 text-center sm:text-left">
        <div className="w-12 h-12 rounded-lg bg-blue-600 text-white flex items-center justify-center shrink-0 shadow-sm">
          <FileSpreadsheet size={26} />
        </div>
        <div>
          <p className="text-base sm:text-lg font-extrabold text-slate-900">
            Cargar archivo CSV desde Stock
          </p>
          <p className="text-sm text-slate-700 mt-0.5">
            Hacé clic acá o arrastrá el archivo .csv para cargar el cliente y los artículos automáticamente
          </p>
        </div>
      </div>

      <span className="bg-blue-600 hover:bg-blue-700 text-white px-5 py-3 rounded-md font-extrabold text-sm flex items-center gap-2 shrink-0 shadow-sm">
        <Upload size={18} />
        Elegir archivo CSV
      </span>

      <input
        ref={inputRef}
        type="file"
        accept=".csv"
        className="hidden"
        onChange={handleFileChange}
      />
    </div>
  );
};
