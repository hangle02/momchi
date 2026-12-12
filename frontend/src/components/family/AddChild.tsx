import { useState } from "react";
import {
  DEFAULT_ALLOWANCE,
  DEFAULT_CHORES,
  DEFAULT_KID,
  DEFAULT_STUDY,
  PRIVACY_TEXT,
  SCENARIO_TEXT,
  shortVnd,
  studyPockets,
  suggestedPrivacy,
} from "../../lib/family";
import type { AllowanceSettings, KidSettings, NewChild, Scenario, StudySettings } from "../../lib/family";
import { api } from "../../lib/api";
import { getCurrentUser } from "../../lib/format";
import { FIELD, FIELD_LABEL } from "../ui/fields";
import Icon from "../ui/icons";
import type { IconName } from "../ui/icons";
import { ChoiceCard, MoneyField } from "./parts";

const SCENARIO_ICON: Record<Scenario, IconName> = { kid: "star", lixi: "sparkle", study: "house", allowance: "wallet" };
/** Mốc tuổi được tự mở tài khoản thanh toán (Thông tư 17/2024/TT-NHNN): dưới mốc này dùng ví phụ ba mẹ tạo. */
const KID_MAX_AGE = 14;
const STEPS = ["Dùng cho việc gì", "Về con", "Mời con"];
const defaultAge = (s: Scenario) => (s === "study" ? 19 : s === "lixi" || s === "kid" ? 9 : 13);

/** Thêm con theo 3 bước. Bước 1 chỉ một câu hỏi; bước 2 hỏi tên, tuổi, còn lại Momchi điền sẵn
 *  (gập lại, bấm "Sửa" mới mở). Bước 3 (mời con) là màn ParentSide sau khi tạo. */
export default function AddChild({ onCreate, onCancel }: { onCreate: (c: NewChild) => void; onCancel?: () => void }) {
  const [scenario, setScenario] = useState<Scenario | null>(null);
  const [name, setName] = useState("");
  const [age, setAge] = useState(16);
  const [editing, setEditing] = useState(false);
  const [study, setStudy] = useState<StudySettings>(DEFAULT_STUDY);
  const [allowance, setAllowance] = useState<AllowanceSettings>(DEFAULT_ALLOWANCE);
  const [kid, setKid] = useState<KidSettings>(DEFAULT_KID);
  const user = getCurrentUser();
  const [story, setStory] = useState("");
  const [reading, setReading] = useState(false);
  const [aiNote, setAiNote] = useState<string | null>(null);

  /** Ba mẹ kể một câu: AI (hoặc code khi không có AI) điền bản nháp; ba mẹ xem lại ở bước 2. */
  const readStory = async () => {
    if (!user || story.trim().length < 3) return;
    setReading(true);
    try {
      const d = await api.familyParseSetup(user, story.trim());
      setAiNote(d.note);
      if (d.source === "none" || !d.scenario) return;
      const sc = d.scenario;
      if (d.name) setName(d.name);
      setAge(d.age ?? defaultAge(sc));
      if (sc === "study") {
        setStudy({
          monthly: d.monthly ?? DEFAULT_STUDY.monthly,
          depositDay: d.deposit_day ?? DEFAULT_STUDY.depositDay,
          rent: d.rent ?? DEFAULT_STUDY.rent,
          rentDay: d.rent_day ?? DEFAULT_STUDY.rentDay,
          utilities: d.utilities ?? DEFAULT_STUDY.utilities,
        });
      }
      if (sc === "allowance") {
        setAllowance({
          ...DEFAULT_ALLOWANCE,
          weekly: d.weekly ?? DEFAULT_ALLOWANCE.weekly,
          threshold: d.threshold ?? DEFAULT_ALLOWANCE.threshold,
        });
      }
      setEditing(sc !== "lixi");
      setScenario(sc);
    } catch {
      setAiNote("Momchi chưa đọc được câu này, bạn chọn tình huống bên dưới giúp Momchi nha.");
    } finally {
      setReading(false);
    }
  };

  const step = scenario ? 1 : 0;
  const pockets = scenario === "study" ? studyPockets(study) : null;
  const studyError = scenario === "study" && !pockets ? "Tiền trọ và điện nước đang nhiều hơn tiền tháng." : null;
  const kidError =
    scenario === "kid" && age > KID_MAX_AGE
      ? "Từ 15 tuổi con tự mở ví riêng được. Bạn chọn Tiền tiêu vặt hoặc Con học xa nhà nha."
      : null;
  const ok = scenario && name.trim() && age >= 1 && age <= 25 && !studyError && !kidError;

  return (
    <section aria-labelledby="add-title" className="card flex flex-col gap-5">
      <ol aria-label="Các bước" className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
        {STEPS.map((s, i) => (
          <li key={s} aria-current={i === step ? "step" : undefined} className="flex items-center gap-2">
            <span
              className={`flex size-5 items-center justify-center rounded-full text-[11px] font-semibold ${
                i < step ? "bg-ink text-surface" : i === step ? "bg-brand text-white" : "bg-active text-muted"
              }`}
            >
              {i < step ? <Icon name="check" size={12} /> : i + 1}
            </span>
            <span className={i === step ? "font-medium text-ink" : "text-muted"}>{s}</span>
            {i < STEPS.length - 1 && <span className="h-px w-4 bg-control" aria-hidden />}
          </li>
        ))}
      </ol>

      {step === 0 ? (
        <>
          <div>
            <h2 id="add-title" className="text-xl font-semibold text-ink">
              Bạn muốn dùng Nhà Mình cho việc gì?
            </h2>
            <p className="mt-1 text-sm text-muted">Kể Momchi nghe một câu, hoặc chọn một tình huống. Bạn chỉ sửa nếu muốn.</p>
          </div>
          <div className="flex flex-col gap-3 rounded-tile bg-coral-soft p-4">
            <label className={FIELD_LABEL}>
              <span className="flex items-center gap-1.5">
                <Icon name="sparkle" size={16} className="text-coral-text" />
                Kể Momchi nghe
              </span>
              <textarea
                value={story}
                onChange={(e) => setStory(e.target.value.slice(0, 300))}
                rows={2}
                placeholder="VD: Con Lan 19 tuổi lên Sài Gòn học, trọ 3tr đóng ngày 5, mỗi tháng gửi 5tr"
                className={`${FIELD} h-auto min-h-20 py-2 leading-6`}
              />
            </label>
            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                disabled={reading || story.trim().length < 3}
                onClick={readStory}
                className="btn btn-primary"
              >
                <Icon name="sparkle" size={16} />
                {reading ? "Momchi đang đọc…" : "Momchi điền giúp"}
              </button>
              {aiNote && !scenario && <p className="text-sm text-ink">{aiNote}</p>}
            </div>
          </div>
          <p className="text-xs font-medium text-muted">Hoặc chọn tình huống</p>
          <div className="flex flex-col gap-2">
            {(Object.keys(SCENARIO_TEXT) as Scenario[]).map((s) => (
              <ChoiceCard
                key={s}
                name="scenario"
                checked={false}
                onSelect={() => {
                  setScenario(s);
                  setAge(defaultAge(s));
                  setAiNote(null);
                }}
                icon={SCENARIO_ICON[s]}
                title={SCENARIO_TEXT[s].title}
                sub={SCENARIO_TEXT[s].sub}
              />
            ))}
          </div>
          {onCancel && (
            <div>
              <button type="button" onClick={onCancel} className="btn-text">
                Thôi
              </button>
            </div>
          )}
        </>
      ) : (
        scenario && (
          <>
            <div>
              <button type="button" onClick={() => setScenario(null)} className="btn-text -ml-1 inline-flex items-center gap-1 text-sm">
                <Icon name="chevron-right" size={14} className="rotate-180" />
                {SCENARIO_TEXT[scenario].title}
              </button>
              <h2 id="add-title" className="mt-1 text-xl font-semibold text-ink">
                Về con
              </h2>
            </div>
            {aiNote && (
              <p role="status" className="flex items-start gap-2 rounded-tile bg-coral-soft px-4 py-3 text-sm text-ink">
                <Icon name="sparkle" size={16} className="mt-0.5 shrink-0 text-coral-text" />
                {aiNote}
              </p>
            )}

            <div className="grid gap-4 sm:grid-cols-[1fr_120px]">
              <label className={FIELD_LABEL}>
                Tên con
                <input value={name} onChange={(e) => setName(e.target.value)} placeholder="VD: Lan" className={FIELD} />
              </label>
              <label className={FIELD_LABEL}>
                Tuổi
                <input
                  inputMode="numeric"
                  value={age || ""}
                  onChange={(e) => setAge(Number(e.target.value.replace(/\D/g, "") || 0))}
                  className={`${FIELD} tabular`}
                />
              </label>
            </div>

            <div className="flex flex-col gap-3 rounded-tile bg-raised p-4">
              <div className="flex items-center justify-between gap-3">
                <p className="text-xs font-medium text-muted">Momchi điền sẵn</p>
                {scenario !== "lixi" && (
                  <button type="button" onClick={() => setEditing((e) => !e)} className="text-sm font-semibold text-brand-text hover:underline" aria-expanded={editing}>
                    {editing ? "Xong" : "Sửa"}
                  </button>
                )}
              </div>
              <ul className="flex flex-col gap-2 text-sm text-ink">
                {presetLines(scenario, study, allowance, kid, name.trim() || "con").map((l) => (
                  <li key={l} className="flex items-start gap-2">
                    <Icon name="check" size={16} className="mt-0.5 shrink-0 text-mint-text" />
                    {l}
                  </li>
                ))}
                <li className="flex items-start gap-2">
                  <Icon name="lock" size={16} className="mt-0.5 shrink-0 text-muted" />
                  <span>
                    Riêng tư gợi ý cho {age || "…"} tuổi: {PRIVACY_TEXT[suggestedPrivacy(age)].title.toLowerCase()}. Con tự chọn
                    khi nhận lời mời.
                  </span>
                </li>
              </ul>

              {editing && scenario === "study" && (
                <div className="grid gap-4 border-t border-rule pt-4 sm:grid-cols-2">
                  <MoneyField label="Tiền mỗi tháng" value={study.monthly} onChange={(monthly) => setStudy({ ...study, monthly })} />
                  <DayField label="Ngày nạp" value={study.depositDay} onChange={(depositDay) => setStudy({ ...study, depositDay })} />
                  <MoneyField label="Tiền trọ" value={study.rent} onChange={(rent) => setStudy({ ...study, rent })} />
                  <DayField label="Ngày đóng trọ" value={study.rentDay} onChange={(rentDay) => setStudy({ ...study, rentDay })} />
                  <MoneyField
                    label="Điện nước (ước chừng)"
                    value={study.utilities}
                    onChange={(utilities) => setStudy({ ...study, utilities })}
                  />
                </div>
              )}
              {editing && scenario === "allowance" && (
                <div className="grid gap-4 border-t border-rule pt-4 sm:grid-cols-2">
                  <MoneyField label="Tiền mỗi tuần" value={allowance.weekly} onChange={(weekly) => setAllowance({ ...allowance, weekly })} />
                  <MoneyField
                    label="Cần ba mẹ duyệt khi lớn hơn"
                    value={allowance.threshold}
                    onChange={(threshold) => setAllowance({ ...allowance, threshold })}
                  />
                </div>
              )}
              {editing && scenario === "kid" && (
                <div className="grid gap-4 border-t border-rule pt-4 sm:grid-cols-2">
                  <MoneyField
                    label="Thưởng bằng tiền tối đa mỗi tuần"
                    value={kid.weeklyCap}
                    onChange={(weeklyCap) => setKid({ ...kid, weeklyCap })}
                    quick={[20_000, 50_000, 100_000]}
                  />
                  <MoneyField
                    label="Khoản chi cần ba mẹ duyệt khi lớn hơn"
                    value={kid.threshold}
                    onChange={(threshold) => setKid({ ...kid, threshold })}
                  />
                </div>
              )}
              {(studyError || kidError) && (
                <p role="alert" className="text-sm text-coral-text">
                  {studyError ?? kidError}
                </p>
              )}
            </div>

            <button
              type="button"
              disabled={!ok}
              onClick={() =>
                onCreate({
                  name,
                  age,
                  scenario,
                  study: scenario === "study" ? study : undefined,
                  allowance: scenario === "allowance" ? allowance : undefined,
                  kid: scenario === "kid" ? kid : undefined,
                  chores: scenario === "kid" ? DEFAULT_CHORES.filter((c) => c.reward.kind === "star" || c.reward.amount <= kid.weeklyCap) : undefined,
                })
              }
              className="btn btn-primary w-full sm:w-auto sm:self-start"
            >
              Tạo và mời con
            </button>
          </>
        )
      )}
    </section>
  );
}

function presetLines(
  s: Scenario,
  study: StudySettings,
  allowance: AllowanceSettings,
  kid: KidSettings,
  name: string,
): string[] {
  if (s === "kid") {
    return [
      `${cap(name)} chọn một món muốn mua, ba mẹ đồng ý một lần. Đủ tiền thì con tự mua, không phải xin lại.`,
      `Việc nhà gợi ý: ${DEFAULT_CHORES.map((c) => c.title.toLowerCase()).join(", ")}. Việc thường ngày thưởng sao, việc thêm thưởng tiền.`,
      `Thưởng bằng tiền tối đa ${shortVnd(kid.weeklyCap)} mỗi tuần, trừ từ Quỹ của bạn. Không bao giờ trừ tiền của con.`,
      "Ba ngăn: Tiêu dần, Mục tiêu, Để dành. Lì xì Tết chia thẳng vào đây.",
    ];
  }
  if (s === "study") {
    const p = studyPockets(study);
    const food = p?.find((x) => x.id === "food")?.balance ?? 0;
    const free = p?.find((x) => x.id === "free")?.balance ?? 0;
    return [
      `Mỗi tháng ${shortVnd(study.monthly)}, nạp ngày ${study.depositDay}.`,
      `Trọ ${shortVnd(study.rent)} (ngày ${study.rentDay}) và điện nước ${shortVnd(study.utilities)} tự trả, cả hai nhận biên nhận.`,
      `Ăn uống ${shortVnd(food)}, tự do ${shortVnd(free)}. ${cap(name)} chỉ thấy "hôm nay còn tiêu được bao nhiêu".`,
      "Cuối tháng tiền dư vào Tiết kiệm.",
    ];
  }
  if (s === "allowance") {
    return [
      `Mỗi thứ Hai ${shortVnd(allowance.weekly)} vào ví.`,
      `Khoản lớn hơn ${shortVnd(allowance.threshold)} cần ba mẹ duyệt, một chạm trên thông báo.`,
      'Game và cá cược tắt sẵn. Chi vào đó sẽ hiện nút "Xin ba mẹ?".',
    ];
  }
  return [
    "Quỹ Lì Xì có QR riêng, họ hàng quét và gửi kèm lời chúc.",
    "Ra Giêng, hai bên cùng chia 50/30/20 (tiêu dần, để dành, mục tiêu).",
    "Phần để dành được khóa, rút ra cần ba mẹ duyệt.",
  ];
}

function DayField({ label, value, onChange }: { label: string; value: number; onChange: (v: number) => void }) {
  return (
    <label className={FIELD_LABEL}>
      {label}
      <select value={value} onChange={(e) => onChange(Number(e.target.value))} className={`${FIELD} tabular`}>
        {Array.from({ length: 28 }, (_, i) => i + 1).map((d) => (
          <option key={d} value={d}>
            Ngày {d} hằng tháng
          </option>
        ))}
      </select>
    </label>
  );
}

const cap = (name: string) => name.charAt(0).toUpperCase() + name.slice(1);
