import React, { useEffect, useState } from 'react';
import {
  ArrowDownLeft,
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  CheckCircle2,
  FileText,
  Loader2,
  Upload,
  X,
} from 'lucide-react';
import type { RechargeReceiptInfo } from '../types/invest.ts';
import { formatKz } from '../utils/format.ts';

export type WalletModalMode = 'recharge' | 'withdraw';
type RechargeStep = 'form' | 'processing' | 'receipt';

interface WalletActionModalProps {
  mode: WalletModalMode;
  availableKz: number;
  suggestedAmountKz?: number;
  onClose: () => void;
  onRecharge: (
    amountKz: number,
    method: string,
    receipt?: RechargeReceiptInfo,
  ) => Promise<void>;
  onWithdraw: (amountKz: number, method: string, destination: string) => Promise<void>;
  minRechargeKz: number;
  minWithdrawKz: number;
  withdrawFeeRate: number;
}

const QUICK_RECHARGE_AMOUNTS = [10000, 15000, 20000, 30000, 50000, 100000];

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('Não foi possível ler o ficheiro selecionado.'));
      }
    };
    reader.onerror = () => reject(new Error('Erro ao ler o comprovante selecionado.'));
    reader.readAsDataURL(file);
  });
}

function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Não foi possível processar a imagem do comprovante.'));
    img.src = src;
  });
}

function normalizeDataUrlBase64(dataUrl: string, targetMime: string): string {
  const commaIdx = dataUrl.indexOf(',');
  if (commaIdx === -1) return dataUrl;
  const base64Part = dataUrl.slice(commaIdx + 1).replace(/\s+/g, '');
  return `data:${targetMime};base64,${base64Part}`;
}

async function prepareReceiptUpload(file: File): Promise<RechargeReceiptInfo> {
  const safeName = (file.name || '').trim().slice(0, 160) || 'comprovante';
  const lowerName = safeName.toLowerCase();
  const rawType = (file.type || '').toLowerCase();
  const normalizedType = rawType === 'image/jpg' ? 'image/jpeg' : rawType;

  if (normalizedType === 'application/pdf' || lowerName.endsWith('.pdf')) {
    if (file.size > 500 * 1024) {
      throw new Error(
        'O PDF excede 500 KB. Envie um PDF até 500 KB ou uma captura de ecrã (imagem JPG/PNG).',
      );
    }
    const rawPdfDataUrl = await readFileAsDataUrl(file);
    const dataUrl = rawPdfDataUrl.startsWith('data:application/pdf;base64,')
      ? rawPdfDataUrl
      : normalizeDataUrlBase64(rawPdfDataUrl, 'application/pdf');
    if (dataUrl.length > 740_000) {
      throw new Error('O PDF excede o limite permitido. Utilize uma imagem do comprovante.');
    }
    return {
      fileName: safeName,
      mimeType: 'application/pdf',
      dataUrl,
      sizeBytes: dataUrl.length,
    };
  }

  const looksLikeImageByExt = /\.(jpe?g|png|webp|gif|bmp|avif|jfif|heic|heif)$/i.test(lowerName);
  if (!normalizedType.startsWith('image/') && !looksLikeImageByExt) {
    throw new Error('Formato não suportado. Envie uma imagem (JPG, PNG, WEBP) ou PDF.');
  }

  const rawDataUrl = await readFileAsDataUrl(file);
  const directMimes = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];
  if (rawDataUrl.length <= 280_000 && directMimes.includes(normalizedType)) {
    const cleanDirectUrl = rawDataUrl.startsWith(`data:${normalizedType};base64,`)
      ? rawDataUrl
      : normalizeDataUrlBase64(rawDataUrl, normalizedType);
    return {
      fileName: safeName,
      mimeType: normalizedType,
      dataUrl: cleanDirectUrl,
      sizeBytes: cleanDirectUrl.length,
    };
  }

  const img = await loadImageElement(rawDataUrl);
  const attempts: Array<{ maxDim: number; quality: number }> = [
    { maxDim: 1280, quality: 0.78 },
    { maxDim: 960, quality: 0.65 },
    { maxDim: 760, quality: 0.55 },
  ];

  for (const attempt of attempts) {
    const scale = Math.min(1, attempt.maxDim / Math.max(img.width, img.height, 1));
    const width = Math.max(1, Math.round(img.width * scale));
    const height = Math.max(1, Math.round(img.height * scale));
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) break;
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(img, 0, 0, width, height);
    const compressed = canvas.toDataURL('image/jpeg', attempt.quality);
    if (compressed.length <= 720_000) {
      return {
        fileName: safeName,
        mimeType: 'image/jpeg',
        dataUrl: compressed,
        sizeBytes: compressed.length,
      };
    }
  }

  throw new Error(
    'A imagem do comprovante é demasiado pesada. Envie uma captura de ecrã ou imagem mais leve.',
  );
}

export const WalletActionModal: React.FC<WalletActionModalProps> = ({
  mode,
  availableKz,
  suggestedAmountKz,
  onClose,
  onRecharge,
  onWithdraw,
  minRechargeKz,
  minWithdrawKz,
  withdrawFeeRate,
}) => {
  const [amountStr, setAmountStr] = useState<string>(
    suggestedAmountKz && suggestedAmountKz > 0 ? String(suggestedAmountKz) : '',
  );
  const [method, setMethod] = useState<string>('Multicaixa Express');
  const [destination, setDestination] = useState<string>('');
  const [rechargeStep, setRechargeStep] = useState<RechargeStep>('form');
  const [pendingRechargeAmount, setPendingRechargeAmount] = useState<number>(0);
  const [progressWidth, setProgressWidth] = useState<number>(0);
  const [receiptFile, setReceiptFile] = useState<File | null>(null);
  const [preparedReceipt, setPreparedReceipt] = useState<RechargeReceiptInfo | null>(null);
  const [preparingReceipt, setPreparingReceipt] = useState(false);
  const [receiptPreviewUrl, setReceiptPreviewUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [doneMsg, setDoneMsg] = useState<string | null>(null);

  const isRecharge = mode === 'recharge';
  const minAmount = isRecharge ? minRechargeKz : minWithdrawKz;
  const feePercent = Math.round(withdrawFeeRate * 100);

  // Handle 2-second processing delay before opening receipt upload step
  useEffect(() => {
    if (!isRecharge || rechargeStep !== 'processing') {
      setProgressWidth(0);
      return;
    }

    const animTimer = window.setTimeout(() => {
      setProgressWidth(100);
    }, 30);

    const stepTimer = window.setTimeout(() => {
      setRechargeStep('receipt');
      setError(null);
    }, 2000);

    return () => {
      window.clearTimeout(animTimer);
      window.clearTimeout(stepTimer);
    };
  }, [isRecharge, rechargeStep]);

  // Clean up object URL for receipt image preview
  useEffect(() => {
    return () => {
      if (receiptPreviewUrl) {
        URL.revokeObjectURL(receiptPreviewUrl);
      }
    };
  }, [receiptPreviewUrl]);

  const parsedPreview = Number(amountStr.replace(/\s+/g, '').replace(',', '.'));
  const validPreviewAmount =
    Number.isFinite(parsedPreview) && parsedPreview > 0
      ? Math.round(parsedPreview * 100) / 100
      : 0;
  const previewFeeKz = Math.round(validPreviewAmount * withdrawFeeRate * 100) / 100;
  const previewNetKz = Math.max(0, Math.round((validPreviewAmount - previewFeeKz) * 100) / 100);

  const handleReceiptSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    setError(null);
    const file = e.target.files?.[0] ?? null;
    e.target.value = '';
    if (!file) return;

    if (receiptPreviewUrl) {
      URL.revokeObjectURL(receiptPreviewUrl);
    }

    setPreparingReceipt(true);
    setPreparedReceipt(null);
    setReceiptFile(file);
    try {
      const prepared = await prepareReceiptUpload(file);
      setPreparedReceipt(prepared);
      if (prepared.mimeType.startsWith('image/')) {
        setReceiptPreviewUrl(prepared.dataUrl);
      } else {
        setReceiptPreviewUrl(null);
      }
    } catch (err) {
      setReceiptFile(null);
      setPreparedReceipt(null);
      setReceiptPreviewUrl(null);
      setError(err instanceof Error ? err.message : 'Erro ao preparar o comprovante.');
    } finally {
      setPreparingReceipt(false);
    }
  };

  const handleClearReceipt = () => {
    if (receiptPreviewUrl && receiptPreviewUrl.startsWith('blob:')) {
      URL.revokeObjectURL(receiptPreviewUrl);
    }
    setReceiptFile(null);
    setPreparedReceipt(null);
    setReceiptPreviewUrl(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const cleanNum = Number(amountStr.replace(/\s+/g, '').replace(',', '.'));
    if (!Number.isFinite(cleanNum) || cleanNum < minAmount) {
      setError(
        isRecharge
          ? `O valor mínimo de recarga é ${formatKz(minRechargeKz)}.`
          : `O levantamento mínimo é de ${formatKz(minWithdrawKz)}.`,
      );
      return;
    }

    if (isRecharge) {
      if (cleanNum > 50_000_000) {
        setError('Valor excede o limite permitido por operação.');
        return;
      }
      const rounded = Math.round(cleanNum * 100) / 100;
      setPendingRechargeAmount(rounded);
      setRechargeStep('processing');
      return;
    }

    if (cleanNum > availableKz) {
      setError('O valor solicitado excede o saldo disponível na carteira.');
      return;
    }
    if (destination.trim().length < 6) {
      setError('Indique o IBAN ou número Multicaixa Express de destino.');
      return;
    }

    setLoading(true);
    try {
      const rounded = Math.round(cleanNum * 100) / 100;
      const feeKz = Math.round(rounded * withdrawFeeRate * 100) / 100;
      const netKz = Math.max(0, Math.round((rounded - feeKz) * 100) / 100);
      await onWithdraw(rounded, method, destination.trim());
      setDoneMsg(
        `Pedido de saque de ${formatKz(rounded)} enviado para aprovação do administrador (valor reservado). Taxa de ${feePercent}% (${formatKz(
          feeKz,
        )}) aplicada; líquido a receber após aprovação: ${formatKz(netKz)}.`,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Operação não concluída.');
    } finally {
      setLoading(false);
    }
  };

  const handleCompleteRechargeWithReceipt = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (preparingReceipt) {
      setError('Aguarde a preparação do comprovante.');
      return;
    }

    if (!receiptFile || !preparedReceipt) {
      setError('Coloque o comprovante de pagamento para continuar.');
      return;
    }

    setLoading(true);
    try {
      await onRecharge(pendingRechargeAmount, method, preparedReceipt);
      setDoneMsg(
        `Pedido de depósito de ${formatKz(pendingRechargeAmount)} enviado com o comprovante "${preparedReceipt.fileName}". O administrador já pode visualizar o comprovante e aprovar o saldo.`,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Operação não concluída.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/55 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
    >
      <div className="w-full max-w-md max-h-[90vh] overflow-y-auto bg-white border border-[#E2DACB] rounded-2xl p-6 space-y-5 shadow-2xl">
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-center gap-3">
            <div
              className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                isRecharge
                  ? 'bg-[#B5A57D]/15 text-[#8C7A52]'
                  : 'bg-[#161B24]/10 text-[#161B24]'
              }`}
            >
              {isRecharge ? (
                <ArrowDownLeft className="w-5 h-5" />
              ) : (
                <ArrowUpRight className="w-5 h-5" />
              )}
            </div>
            <div>
              <h2 className="font-display text-lg font-bold text-[#1C2127]">
                {isRecharge
                  ? rechargeStep === 'receipt' && !doneMsg
                    ? 'Enviar Comprovante'
                    : 'Recarregar Carteira'
                  : 'Levantar Saldo'}
              </h2>
              <p className="text-xs text-[#6E6A61]">
                Saldo disponível:{' '}
                <span className="font-mono tabular-nums font-semibold text-[#8C7A52]">
                  {formatKz(availableKz)}
                </span>
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="text-[#6E6A61] hover:text-[#1C2127] p-1 cursor-pointer"
            aria-label="Fechar"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {doneMsg ? (
          <div className="space-y-4 py-2">
            <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 flex items-start gap-3 text-sm text-emerald-900">
              <CheckCircle2 className="w-5 h-5 text-emerald-700 shrink-0 mt-0.5" />
              <span>{doneMsg}</span>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="w-full h-11 rounded-xl bg-[#161B24] hover:bg-[#232A38] text-white text-sm font-semibold transition-colors cursor-pointer"
            >
              Concluir
            </button>
          </div>
        ) : isRecharge && rechargeStep === 'processing' ? (
          <div className="py-8 px-2 flex flex-col items-center text-center space-y-5">
            <div className="w-14 h-14 rounded-2xl bg-[#FAF7F0] border border-[#E2DACB] flex items-center justify-center">
              <Loader2 className="w-7 h-7 text-[#B5A57D] animate-spin" />
            </div>
            <div className="space-y-1.5">
              <h3 className="font-display text-lg font-bold text-[#1C2127]">
                A processar recarga...
              </h3>
              <p className="text-xs text-[#6E6A61] max-w-xs">
                A preparar o pedido de{' '}
                <span className="font-mono font-semibold text-[#1C2127]">
                  {formatKz(pendingRechargeAmount)}
                </span>{' '}
                via {method} para anexar o comprovante.
              </p>
            </div>
            <div className="w-full max-w-xs h-1.5 bg-[#EFE8D8] rounded-full overflow-hidden">
              <div
                className="h-full bg-[#B5A57D] transition-all duration-[1900ms] ease-linear"
                style={{ width: `${progressWidth}%` }}
              />
            </div>
          </div>
        ) : isRecharge && rechargeStep === 'receipt' ? (
          <form onSubmit={handleCompleteRechargeWithReceipt} noValidate className="space-y-4">
            <div className="rounded-xl bg-[#FAF7F0] border border-[#E2DACB] p-3.5 flex items-center justify-between gap-3 text-xs">
              <div>
                <span className="text-[#6E6A61] block">Valor da recarga</span>
                <span className="font-mono tabular-nums text-base font-bold text-[#1C2127]">
                  {formatKz(pendingRechargeAmount)}
                </span>
              </div>
              <div className="text-right">
                <span className="text-[#6E6A61] block">Método</span>
                <span className="font-semibold text-[#8C7A52]">{method}</span>
              </div>
            </div>

            {error && (
              <div
                role="alert"
                className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-900"
              >
                {error}
              </div>
            )}

            <div className="space-y-2">
              <span className="block text-xs font-semibold text-[#1C2127]">
                Comprovante de pagamento
              </span>

              {!receiptFile ? (
                <label className="flex flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed border-[#C9BC9C] hover:border-[#8C7A52] bg-[#FAF7F0]/70 px-4 py-6 text-center cursor-pointer transition-colors">
                  <div className="w-10 h-10 rounded-xl bg-white border border-[#E2DACB] flex items-center justify-center text-[#8C7A52]">
                    <Upload className="w-5 h-5" />
                  </div>
                  <div className="space-y-0.5">
                    <p className="text-xs font-semibold text-[#1C2127]">
                      Toque para colocar o comprovante
                    </p>
                    <p className="text-[11px] text-[#6E6A61]">Imagem (JPG, PNG) ou PDF</p>
                  </div>
                  <input
                    type="file"
                    accept="image/*,.pdf"
                    onChange={handleReceiptSelect}
                    className="sr-only"
                  />
                </label>
              ) : (
                <div className="rounded-xl border border-[#E2DACB] bg-[#FAF7F0] p-3 space-y-3">
                  {receiptPreviewUrl && (
                    <div className="rounded-lg overflow-hidden border border-[#E2DACB] bg-white max-h-44 flex items-center justify-center">
                      <img
                        src={receiptPreviewUrl}
                        alt="Pré-visualização do comprovante"
                        className="w-full h-full max-h-44 object-contain"
                      />
                    </div>
                  )}

                  <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="w-8 h-8 rounded-lg bg-white border border-[#E2DACB] flex items-center justify-center text-[#8C7A52] shrink-0">
                        <FileText className="w-4 h-4" />
                      </div>
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-[#1C2127] truncate">
                          {receiptFile.name}
                        </p>
                        <p className="text-[11px] text-[#6E6A61] font-mono">
                          {preparingReceipt
                            ? 'A preparar imagem para envio...'
                            : `${formatBytes(receiptFile.size)} · Pronto para envio`}
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={handleClearReceipt}
                      className="text-xs font-semibold text-[#8C7A52] hover:underline shrink-0 cursor-pointer"
                    >
                      Remover
                    </button>
                  </div>
                </div>
              )}
            </div>


            <div className="flex items-center gap-3 pt-1">
              <button
                type="button"
                onClick={() => {
                  setError(null);
                  setRechargeStep('form');
                }}
                disabled={loading || preparingReceipt}
                className="h-11 px-4 rounded-xl border border-[#C9BC9C] text-sm font-semibold text-[#8C7A52] hover:bg-[#FAF7F0] inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
              >
                <ArrowLeft className="w-4 h-4" />
                <span>Voltar</span>
              </button>
              <button
                type="submit"
                disabled={loading || preparingReceipt || !preparedReceipt}
                className="flex-1 h-11 rounded-xl bg-[#B5A57D] hover:bg-[#A39268] disabled:opacity-60 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
              >
                <span>
                  {preparingReceipt
                    ? 'A preparar...'
                    : loading
                      ? 'A enviar...'
                      : 'Continuar'}
                </span>
                {!loading && !preparingReceipt && <ArrowRight className="w-4 h-4" />}
              </button>
            </div>
          </form>
        ) : (
          <form onSubmit={handleSubmit} noValidate className="space-y-4">
            {error && (
              <div
                role="alert"
                className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-900"
              >
                {error}
              </div>
            )}

            {isRecharge && (
              <div className="space-y-1.5">
                <span className="block text-xs font-semibold text-[#6E6A61]">Valores rápidos</span>
                <div className="grid grid-cols-3 gap-2">
                  {QUICK_RECHARGE_AMOUNTS.map((val) => {
                    const active = Number(amountStr) === val;
                    return (
                      <button
                        key={val}
                        type="button"
                        onClick={() => setAmountStr(String(val))}
                        className={`py-2 px-2 rounded-lg text-xs font-mono tabular-nums font-semibold border transition-colors cursor-pointer ${
                          active
                            ? 'bg-[#B5A57D] text-white border-[#B5A57D]'
                            : 'bg-[#FAF7F0] text-[#1C2127] border-[#E2DACB] hover:border-[#B5A379]'
                        }`}
                      >
                        {formatKz(val)}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <label className="block text-xs font-semibold text-[#1C2127]" htmlFor="wallet-amount">
                  Valor (Kz) · Mínimo {formatKz(minAmount)}
                </label>
                {!isRecharge && availableKz >= minWithdrawKz && (
                  <button
                    type="button"
                    onClick={() => setAmountStr(String(availableKz))}
                    className="text-xs font-semibold text-[#8C7A52] hover:underline cursor-pointer"
                  >
                    Usar saldo total
                  </button>
                )}
              </div>
              <input
                id="wallet-amount"
                type="number"
                min={minAmount}
                step="any"
                value={amountStr}
                onChange={(e) => setAmountStr(e.target.value)}
                placeholder={isRecharge ? 'Ex.: 10000' : `Mínimo ${minWithdrawKz}`}
                className="w-full h-11 px-3.5 bg-[#FAF7F0] border border-[#E2DACB] rounded-xl font-mono tabular-nums text-sm text-[#1C2127] focus:outline-none focus:border-[#B5A379]"
              />
            </div>

            {!isRecharge && (
              <div className="rounded-xl bg-[#FAF7F0] border border-[#E2DACB] p-3.5 space-y-2 text-xs">
                <div className="flex items-center justify-between">
                  <span className="text-[#6E6A61]">Valor solicitado</span>
                  <span className="font-mono tabular-nums font-semibold text-[#1C2127]">
                    {formatKz(validPreviewAmount)}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-[#6E6A61]">Taxa de levantamento ({feePercent}%)</span>
                  <span className="font-mono tabular-nums font-semibold text-[#991B1B]">
                    -{formatKz(previewFeeKz)}
                  </span>
                </div>
                <div className="flex items-center justify-between pt-2 border-t border-[#E2DACB]">
                  <span className="font-semibold text-[#1C2127]">Valor líquido a receber</span>
                  <span className="font-mono tabular-nums font-bold text-emerald-700">
                    {formatKz(previewNetKz)}
                  </span>
                </div>
              </div>
            )}

            <div className="space-y-1.5">
              <span className="block text-xs font-semibold text-[#1C2127]">Método</span>
              <div className="grid grid-cols-2 gap-2">
                {['Multicaixa Express', 'Transferência IBAN'].map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setMethod(m)}
                    className={`py-2.5 px-3 rounded-xl text-xs font-semibold border transition-colors cursor-pointer ${
                      method === m
                        ? 'bg-[#161B24] text-white border-[#161B24]'
                        : 'bg-white text-[#5A564E] border-[#E2DACB] hover:border-[#B5A379]'
                    }`}
                  >
                    {m}
                  </button>
                ))}
              </div>
            </div>

            {!isRecharge && (
              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-[#1C2127]" htmlFor="wallet-dest">
                  {method === 'Multicaixa Express'
                    ? 'Número de Telefone Multicaixa'
                    : 'IBAN da Conta Bancária'}
                </label>
                <input
                  id="wallet-dest"
                  type="text"
                  value={destination}
                  onChange={(e) => setDestination(e.target.value)}
                  placeholder={
                    method === 'Multicaixa Express'
                      ? 'Ex.: 923 000 000'
                      : 'Ex.: AO06 0000 0000 0000 0000 0000 0'
                  }
                  className="w-full h-11 px-3.5 bg-[#FAF7F0] border border-[#E2DACB] rounded-xl text-sm text-[#1C2127] focus:outline-none focus:border-[#B5A379]"
                />
              </div>
            )}

            <div className="flex items-center gap-3 pt-1">
              <button
                type="button"
                onClick={onClose}
                disabled={loading}
                className="flex-1 h-11 rounded-xl border border-[#C9BC9C] text-sm font-semibold text-[#8C7A52] hover:bg-[#FAF7F0] transition-colors cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={loading}
                className={`flex-1 h-11 rounded-xl text-white text-sm font-semibold transition-colors cursor-pointer ${
                  isRecharge
                    ? 'bg-[#B5A57D] hover:bg-[#A39268]'
                    : 'bg-[#161B24] hover:bg-[#232A38]'
                }`}
              >
                {loading
                  ? 'A enviar...'
                  : isRecharge
                    ? 'Continuar para Comprovante'
                    : 'Solicitar Saque'}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};
