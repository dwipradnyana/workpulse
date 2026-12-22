import { useEffect, useState } from "react";
import { required, resolveInput, type ParseSetting } from "../../lib/settingInput";
import { Input, type InputProps } from "./Input";

export interface SettingInputProps extends Omit<InputProps, "value" | "onChange" | "onBlur" | "onKeyDown"> {
  value: string;
  parse?: ParseSetting;
  onSave: (value: string) => void;
}

/** A field that saves when the user leaves it or presses Enter. Escape brings back the saved value. */
export function SettingInput({ value, parse = required, onSave, ...rest }: SettingInputProps) {
  const [draft, setDraft] = useState(value);
  useEffect(() => setDraft(value), [value]);

  return (
    <Input
      {...rest}
      value={draft}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={() => {
        const next = resolveInput(draft, value, parse);
        setDraft(next.value);
        if (next.save) onSave(next.value);
      }}
      onKeyDown={(e) => {
        if (e.key === "Enter") e.currentTarget.blur();
        if (e.key === "Escape") setDraft(value);
      }}
    />
  );
}
