import { useRef, useState } from 'react';

import { Button } from '../components/ui/Button.js';
import type { UseComplaintOffice } from './useComplaintOffice.js';

interface ComplaintUploadProps {
  office: UseComplaintOffice;
}

export function ComplaintUpload({ office }: ComplaintUploadProps) {
  const { state, actions } = office;
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [dragOver, setDragOver] = useState(false);

  const handleFiles = (files: FileList | null): void => {
    const file = files?.[0];
    if (file) void actions.loadFile(file);
  };

  return (
    <div className="flex flex-col gap-12">
      <div
        className={`border-2 border-dashed p-16 text-center rounded-none ${
          dragOver ? 'border-accent bg-bg-dark' : 'border-border'
        }`}
        onDragOver={(e) => {
          e.preventDefault();
          setDragOver(true);
        }}
        onDragLeave={() => setDragOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragOver(false);
          handleFiles(e.dataTransfer.files);
        }}
      >
        <p className="text-sm text-text mb-8">파일을 이곳에 끌어다 놓으세요.</p>
        <div className="flex items-center justify-center gap-8">
          <Button variant="accent" size="sm" onClick={() => fileInputRef.current?.click()}>
            파일 선택
          </Button>
          <Button variant="default" size="sm" onClick={() => actions.loadSample()}>
            샘플 민원 불러오기
          </Button>
        </div>
        <input
          ref={fileInputRef}
          type="file"
          accept=".xlsx,.xls,.csv"
          className="hidden"
          onChange={(e) => {
            handleFiles(e.target.files);
            e.target.value = '';
          }}
        />
      </div>

      {state.fileMeta && <p className="text-2xs text-text-muted">{state.fileMeta}</p>}

      {state.headers.length > 0 && (
        <div className="flex flex-col gap-8">
          <div className="grid grid-cols-3 gap-8">
            <ColumnSelect
              label="민원 신청번호"
              headers={state.headers}
              value={state.idColumn}
              onChange={(v) => actions.setColumn('idColumn', v)}
              allowEmpty
            />
            <ColumnSelect
              label="민원 제목"
              headers={state.headers}
              value={state.titleColumn}
              onChange={(v) => actions.setColumn('titleColumn', v)}
              allowEmpty
            />
            <ColumnSelect
              label="민원 내용 *"
              headers={state.headers}
              value={state.contentColumn}
              onChange={(v) => actions.setColumn('contentColumn', v)}
              allowEmpty={false}
            />
          </div>
          <Button variant="accent" size="sm" onClick={() => actions.applyMapping()}>
            매핑 적용
          </Button>
        </div>
      )}
    </div>
  );
}

interface ColumnSelectProps {
  label: string;
  headers: string[];
  value: string;
  onChange: (value: string) => void;
  allowEmpty: boolean;
}

function ColumnSelect({ label, headers, value, onChange, allowEmpty }: ColumnSelectProps) {
  return (
    <div className="flex flex-col gap-4">
      <label className="text-2xs text-text">{label}</label>
      <select
        className="pixel-panel bg-bg p-4 w-full text-text"
        value={value}
        onChange={(e) => onChange(e.target.value)}
      >
        {allowEmpty && <option value="">사용 안 함</option>}
        {headers.map((header) => (
          <option key={header} value={header}>
            {header}
          </option>
        ))}
      </select>
    </div>
  );
}
