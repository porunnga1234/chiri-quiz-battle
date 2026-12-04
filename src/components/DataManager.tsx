import { useState } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  ClipboardCopy,
  Database,
  Download,
  Share2,
  Trash2,
  Upload,
} from 'lucide-react';
import type { Unit } from '../types';
import { decodeShareCode, encodeShareCode, isValidUnit } from '../lib/store';

interface Props {
  units: Unit[];
  onChangeUnits: (units: Unit[]) => void;
  onResetDefaults: () => void;
  onBack: () => void;
}

export default function DataManager({ units, onChangeUnits, onResetDefaults, onBack }: Props) {
  const [jsonInput, setJsonInput] = useState('');
  const [codeInput, setCodeInput] = useState('');
  const [exportCode, setExportCode] = useState('');
  const [exportUnitId, setExportUnitId] = useState<string | null>(null);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);

  const upsertUnits = (incoming: Unit[]) => {
    const next = [...units];
    let added = 0;
    let updated = 0;
    for (const u of incoming) {
      const idx = next.findIndex((x) => x.unitId === u.unitId);
      const normalized: Unit = {
        unitId: u.unitId,
        unitTitle: u.unitTitle,
        badgeTitle: (u as Unit).badgeTitle ?? `${u.unitTitle}マスター`,
        studySheetText: u.studySheetText,
        questions: Array.isArray(u.questions) ? u.questions : [],
      };
      if (idx >= 0) {
        next[idx] = normalized;
        updated += 1;
      } else {
        next.push(normalized);
        added += 1;
      }
    }
    onChangeUnits(next);
    return { added, updated };
  };

  const importJson = () => {
    try {
      const parsed: unknown = JSON.parse(jsonInput);
      const list = Array.isArray(parsed) ? parsed : [parsed];
      if (list.length === 0 || !list.every(isValidUnit)) {
        setMessage({ ok: false, text: 'JSONの形式が正しくありません。unitId / unitTitle / studySheetText / questions を含む単元データを貼り付けてください。' });
        return;
      }
      const { added, updated } = upsertUnits(list as Unit[]);
      setJsonInput('');
      setMessage({ ok: true, text: `取り込み完了: 追加 ${added} 件 / 更新 ${updated} 件` });
    } catch {
      setMessage({ ok: false, text: 'JSONとして読み取れませんでした。貼り付け内容を確認してください。' });
    }
  };

  const importCode = () => {
    try {
      const parsed = decodeShareCode(codeInput);
      const list = Array.isArray(parsed) ? parsed : [parsed];
      if (list.length === 0 || !list.every(isValidUnit)) {
        setMessage({ ok: false, text: '共有コードの内容が単元データとして正しくありません。' });
        return;
      }
      const { added, updated } = upsertUnits(list as Unit[]);
      setCodeInput('');
      setMessage({ ok: true, text: `共有コードから取り込み完了: 追加 ${added} 件 / 更新 ${updated} 件` });
    } catch {
      setMessage({ ok: false, text: '共有コードを読み取れませんでした。コード全体を貼り付けてください。' });
    }
  };

  const copyText = async (text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setMessage({ ok: true, text: `${label}をクリップボードにコピーしました。` });
    } catch {
      setMessage({ ok: false, text: 'コピーに失敗しました。テキストを選択して手動でコピーしてください。' });
    }
  };

  const issueCode = (unit: Unit) => {
    setExportCode(encodeShareCode(unit));
    setExportUnitId(unit.unitId);
  };

  const deleteUnit = (unitId: string) => {
    onChangeUnits(units.filter((u) => u.unitId !== unitId));
    setConfirmDelete(null);
    setMessage({ ok: true, text: '単元を削除しました。' });
  };

  return (
    <div>
      <button
        onClick={onBack}
        className="btn-ghost mb-4 inline-flex items-center gap-1.5 px-3 py-1.5 text-sm font-bold text-ink"
      >
        <ArrowLeft size={16} strokeWidth={2} />
        ホームへ戻る
      </button>

      <div className="card p-5">
        <h2 className="flex items-center gap-2 text-xl font-black">
          <Database size={21} strokeWidth={2} className="text-primary" />
          問題データ管理
        </h2>
        <p className="mt-1 text-sm text-sub">
          単元データはブラウザのローカルストレージに保存されます。JSONの追加・削除、共有コードの発行・読み込みができます。
        </p>
        {message && (
          <p
            className={`mt-3 flex items-center gap-1.5 rounded-card border p-3 text-sm font-bold ${
              message.ok ? 'border-correct bg-correct/10 text-correct' : 'border-wrong bg-wrong/10 text-wrong'
            }`}
          >
            <CheckCircle2 size={16} strokeWidth={2} />
            {message.text}
          </p>
        )}

        <h3 className="mb-2 mt-6 flex items-center gap-1.5 text-sm font-black">
          <Upload size={15} strokeWidth={2} className="text-primary" />
          JSONで単元を追加
        </h3>
        <textarea
          value={jsonInput}
          onChange={(e) => setJsonInput(e.target.value)}
          rows={7}
          placeholder='{"unitId": "...", "unitTitle": "...", "badgeTitle": "...", "studySheetText": "...{{重要語句}}...", "questions": [ ... ]} または単元の配列'
          className="w-full rounded-card border border-cardline bg-paper px-3 py-2 font-mono text-xs leading-relaxed outline-none focus:border-primary"
        />
        <button
          onClick={importJson}
          disabled={!jsonInput.trim()}
          className="btn-solid mt-2 bg-primary px-5 py-2 text-sm font-bold text-white hover:bg-primaryhover disabled:opacity-40"
        >
          このJSONを追加する
        </button>

        <h3 className="mb-2 mt-6 flex items-center gap-1.5 text-sm font-black">
          <Share2 size={15} strokeWidth={2} className="text-primary" />
          共有コードで読み込み
        </h3>
        <textarea
          value={codeInput}
          onChange={(e) => setCodeInput(e.target.value)}
          rows={3}
          placeholder="CHIRI1- から始まる共有コードを貼り付け"
          className="w-full rounded-card border border-cardline bg-paper px-3 py-2 font-mono text-xs leading-relaxed outline-none focus:border-primary"
        />
        <button
          onClick={importCode}
          disabled={!codeInput.trim()}
          className="btn-solid mt-2 bg-primary px-5 py-2 text-sm font-bold text-white hover:bg-primaryhover disabled:opacity-40"
        >
          共有コードから取り込む
        </button>

        {exportCode && (
          <div className="mt-4 rounded-card border border-primary bg-primary/5 p-3">
            <p className="mb-1 text-sm font-bold">
              共有コードを発行しました（単元: {units.find((u) => u.unitId === exportUnitId)?.unitTitle ?? exportUnitId}）
            </p>
            <textarea
              readOnly
              value={exportCode}
              rows={3}
              onFocus={(e) => e.target.select()}
              className="w-full rounded-card border border-cardline bg-white px-3 py-2 font-mono text-xs leading-relaxed"
            />
            <button
              onClick={() => copyText(exportCode, '共有コード')}
              className="btn-ghost mt-2 inline-flex items-center gap-1.5 px-3 py-1.5 text-sm font-bold text-ink"
            >
              <ClipboardCopy size={14} strokeWidth={2} />
              共有コードをコピー
            </button>
          </div>
        )}
      </div>

      <div className="card mt-4 p-5">
        <div className="mb-3 flex items-center justify-between">
          <h3 className="text-sm font-black">登録済み単元（{units.length}件）</h3>
          <button
            onClick={() => {
              onResetDefaults();
              setMessage({ ok: true, text: '初期データに戻しました。' });
            }}
            className="btn-ghost inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold text-ink"
          >
            <Download size={13} strokeWidth={2} />
            初期データに戻す
          </button>
        </div>
        <div className="flex flex-col gap-2">
          {units.map((u) => (
            <div
              key={u.unitId}
              className="flex flex-wrap items-center justify-between gap-2 rounded-card border border-cardline bg-paper px-3 py-2.5"
            >
              <div className="min-w-0">
                <p className="truncate font-bold">{u.unitTitle}</p>
                <p className="font-mono text-xs text-sub">
                  {u.unitId} ・ {u.questions.length} 問
                </p>
              </div>
              <div className="flex shrink-0 gap-1.5">
                <button
                  onClick={() => copyText(JSON.stringify(u, null, 2), '単元JSON')}
                  className="btn-ghost inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-bold text-ink"
                >
                  <ClipboardCopy size={13} strokeWidth={2} />
                  JSONコピー
                </button>
                <button
                  onClick={() => issueCode(u)}
                  className="btn-ghost inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-bold text-ink"
                >
                  <Share2 size={13} strokeWidth={2} />
                  共有コード発行
                </button>
                {confirmDelete === u.unitId ? (
                  <>
                    <button
                      onClick={() => deleteUnit(u.unitId)}
                      className="btn-solid bg-accent px-2.5 py-1.5 text-xs font-bold text-white"
                      style={{ borderColor: '#7f1d1d' }}
                    >
                      本当に削除
                    </button>
                    <button
                      onClick={() => setConfirmDelete(null)}
                      className="btn-ghost px-2.5 py-1.5 text-xs font-bold text-ink"
                    >
                      やめる
                    </button>
                  </>
                ) : (
                  <button
                    onClick={() => setConfirmDelete(u.unitId)}
                    className="btn-ghost inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-bold text-accent"
                  >
                    <Trash2 size={13} strokeWidth={2} />
                    削除
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
