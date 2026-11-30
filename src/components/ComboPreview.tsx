import type { GagInfo } from '../types';
import GagIcon from './GagIcon';

type ComboItem = { gag: GagInfo; organic: number; regular: number };

export function ComboPreview({ items }: { items: ComboItem[] }) {
    return (
        <ul className="space-y-1.5">
            {items.map(({ gag, organic, regular }) => (
                <li key={`${gag.track}:${gag.level}:${gag.name}`} className="flex items-center gap-2">
                    <div aria-hidden="true" className="flex h-9 w-10 shrink-0 select-none items-center justify-center rounded-xl border-2 border-blue-500 bg-gradient-to-b from-blue-500 to-[#00b4ff] shadow-gag">
                        <GagIcon gag={gag} />
                    </div>
                    <div className="min-w-0 leading-tight">
                        <div className="font-bold text-slate-100">{organic === 0 ? `${regular}× ${gag.name}` : gag.name}</div>
                        {organic > 0 && (
                            <div className="text-slate-300">
                                <span className="whitespace-nowrap font-semibold text-emerald-300">{organic} Organic</span>
                                {regular > 0 && (
                                    <> + <span className="whitespace-nowrap">{regular} Regular</span></>
                                )}
                            </div>
                        )}
                    </div>
                </li>
            ))}
        </ul>
    );
}

export default ComboPreview;
