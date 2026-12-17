import { useState } from "react";
import { Inbox, Monitor, Moon, Sparkles, Sun, Zap } from "lucide-react";
import { applyTheme } from "../../lib/theme";
import {
  Badge,
  Banner,
  Button,
  Card,
  CardHeader,
  Dialog,
  DropdownMenu,
  Tooltip,
  TooltipProvider,
  EmptyState,
  Field,
  IconButton,
  Input,
  Kbd,
  PageHeader,
  SegmentedControl,
  Select,
  Spinner,
  Switch,
  Textarea,
} from "./index";

/** Dev-only visual check of every primitive (open with ?window=ui-gallery). */
export default function Gallery() {
  const [dark, setDark] = useState(document.documentElement.dataset.theme !== "light");
  const [seg, setSeg] = useState<"a" | "b" | "c">("a");
  const [on, setOn] = useState(true);
  const [dialog, setDialog] = useState<"none" | "soft" | "hard">("none");
  const [text, setText] = useState("Auto-growing textarea.\nType more lines…");

  const toggleTheme = () => {
    applyTheme(dark ? "light" : "dark");
    setDark(!dark);
  };

  return (
    <TooltipProvider>
    <div className="min-h-screen bg-bg p-8 text-fg">
      <div className="mx-auto flex max-w-[880px] flex-col gap-6">
        <PageHeader
          title="UI Gallery"
          subtitle="Every primitive, every state."
          actions={<Button icon={dark ? Sun : Moon} onClick={toggleTheme}>{dark ? "Light" : "Dark"}</Button>}
        />

        <Card>
          <CardHeader title="Buttons" description="primary · secondary · ghost · danger" />
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="primary" icon={Sparkles}>Generate AI</Button>
            <Button>Secondary</Button>
            <Button variant="ghost">Ghost</Button>
            <Button variant="danger">Delete</Button>
            <Button variant="primary" loading>Saving</Button>
            <Button size="sm">Small</Button>
            <Button disabled>Disabled</Button>
            <IconButton icon={Zap} label="Quick capture" />
            <IconButton icon={Zap} label="Quick capture" variant="secondary" size="sm" />
            <Spinner />
            <Kbd>Ctrl+Alt+Space</Kbd>
          </div>
        </Card>

        <Card>
          <CardHeader title="Form controls" />
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Input" hint="Helper text">
              <Input placeholder="Type here…" />
            </Field>
            <Field label="Select" error="Something is wrong">
              <Select defaultValue="b">
                <option value="a">Option A</option>
                <option value="b">Option B</option>
              </Select>
            </Field>
            <Field label="Textarea" className="sm:col-span-2">
              <Textarea autoGrow value={text} onChange={(e) => setText(e.target.value)} />
            </Field>
            <Switch checked={on} onCheckedChange={setOn} label="Launch at startup" />
            <SegmentedControl
              ariaLabel="Demo"
              value={seg}
              onChange={setSeg}
              options={[
                { value: "a", label: "Light", icon: Sun },
                { value: "b", label: "Dark", icon: Moon },
                { value: "c", label: "System" },
              ]}
            />
          </div>
        </Card>

        <Card>
          <CardHeader title="Badges & banners" />
          <div className="mb-4 flex flex-wrap gap-2">
            <Badge>#note</Badge>
            <Badge tone="accent">#task</Badge>
            <Badge tone="success">#win</Badge>
            <Badge tone="warning">paused</Badge>
            <Badge tone="danger">#blocker</Badge>
          </div>
          <div className="flex flex-col gap-2">
            <Banner tone="info" onDismiss={() => {}}>Info banner.</Banner>
            <Banner tone="success">Workday closed.</Banner>
            <Banner tone="warning" action={<Button size="sm">Change in Settings</Button>}>
              Shortcut conflicts with another app.
            </Banner>
            <Banner tone="danger" onDismiss={() => {}}>Failed to save.</Banner>
          </div>
        </Card>

        <Card>
          <CardHeader title="Overlays" />
          <div className="flex flex-wrap items-center gap-2">
            <Button onClick={() => setDialog("soft")}>Dismissible dialog</Button>
            <Button onClick={() => setDialog("hard")}>Required dialog</Button>
            <Tooltip content="Tooltip on hover and focus">
              <Button variant="ghost">Hover me</Button>
            </Tooltip>
            <DropdownMenu
              trigger={<Button>Theme menu</Button>}
              items={[
                { label: "Light", icon: Sun, checked: !dark, onSelect: () => {} },
                { label: "Dark", icon: Moon, checked: dark, onSelect: () => {} },
                { type: "separator" },
                { label: "System", icon: Monitor, onSelect: () => {} },
              ]}
            />
          </div>
          <Dialog
            open={dialog === "soft"}
            onOpenChange={(o) => !o && setDialog("none")}
            title="End workday"
            description="Esc or clicking outside closes this."
            footer={<Button variant="primary" onClick={() => setDialog("none")}>Done</Button>}
          >
            <p className="text-sm text-fg-secondary">Dialog body.</p>
          </Dialog>
          <Dialog
            open={dialog === "hard"}
            dismissible={false}
            title="Recover focus session"
            footer={<Button variant="primary" onClick={() => setDialog("none")}>Resolve</Button>}
          >
            <p className="text-sm text-fg-secondary">Must be answered.</p>
          </Dialog>
        </Card>

        <Card padding="none">
          <EmptyState icon={Inbox} title="Nothing here yet" description="Logs you add appear here." action={<Button>Add log</Button>} />
        </Card>
      </div>
    </div>
    </TooltipProvider>
  );
}
