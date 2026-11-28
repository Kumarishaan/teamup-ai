import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Field, Input, Select, Textarea } from '@/components/ui/form';
import { TagInput } from '@/components/ui/misc';
import { Alert } from '@/components/ui/feedback';
import { ROLE_SUGGESTIONS, TECHNOLOGIES, techLabel } from '@/lib/technologies';

const toLocalInput = (date) => {
  const d = new Date(date);
  d.setMinutes(d.getMinutes() - d.getTimezoneOffset());
  return d.toISOString().slice(0, 16);
};

export function teamToForm(team) {
  return {
    name: team?.name ?? '',
    type: team?.type ?? 'HACKATHON',
    eventName: team?.eventName ?? '',
    description: team?.description ?? '',
    requiredSkills: team?.requiredSkills ?? [],
    requiredRoles: team?.requiredRoles ?? [],
    maxSize: team?.maxSize ?? 4,
    availabilityRequirement: {
      status: team?.availabilityRequirement?.status ?? 'AVAILABLE',
      commitment: team?.availabilityRequirement?.commitment ?? 'FLEXIBLE',
      note: team?.availabilityRequirement?.note ?? '',
    },
    deadline: team?.deadline ? toLocalInput(team.deadline) : toLocalInput(Date.now() + 7 * 86400000),
    externalLink: team?.externalLink ?? '',
  };
}

export function validateTeam(f, { minSize = 2 } = {}) {
  const e = {};
  if (f.name.trim().length < 3) e.name = 'Team name must be at least 3 characters';
  if (f.eventName.trim().length < 2) e.eventName = 'Enter the hackathon or project name';
  if (f.description.trim().length < 10) e.description = 'Describe the team in at least 10 characters';
  const size = Number(f.maxSize);
  if (!Number.isInteger(size) || size < Math.max(2, minSize) || size > 10) e.maxSize = `Choose between ${Math.max(2, minSize)} and 10 members`;
  if (!f.deadline || new Date(f.deadline).getTime() <= Date.now()) e.deadline = 'Deadline must be in the future';
  if (f.externalLink) {
    try {
      const u = new URL(f.externalLink);
      if (!/^https?:$/.test(u.protocol)) throw new Error();
    } catch {
      e.externalLink = 'Enter a valid http(s) link';
    }
  }
  return e;
}

/** Create/edit form for teams. `minSize` = current member count when editing. */
export function TeamForm({ initial, onSubmit, submitLabel, busy, minSize }) {
  const [form, setForm] = useState(() => teamToForm(initial));
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState(null);
  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }));

  const submit = async (e) => {
    e.preventDefault();
    const next = validateTeam(form, { minSize });
    setErrors(next);
    if (Object.keys(next).length) return;
    setFormError(null);
    try {
      await onSubmit({
        ...form,
        maxSize: Number(form.maxSize),
        deadline: new Date(form.deadline).toISOString(),
        availabilityRequirement: { ...form.availabilityRequirement, note: form.availabilityRequirement.note || undefined },
      });
    } catch (err) {
      setFormError(err.message);
      setErrors(err.fieldErrors?.() ?? {});
    }
  };

  return (
    <form onSubmit={submit} className="space-y-5" noValidate>
      {formError && <Alert variant="error">{formError}</Alert>}
      <div className="grid gap-4 sm:grid-cols-[1fr_200px]">
        <Field label="Team name" error={errors.name} required>
          {(f) => <Input {...f} value={form.name} onChange={(e) => set('name', e.target.value)} placeholder="e.g. FinFlow" />}
        </Field>
        <Field label="Type" required>
          {(f) => (
            <Select {...f} value={form.type} onChange={(e) => set('type', e.target.value)}>
              <option value="HACKATHON">Hackathon</option>
              <option value="PROJECT">Project</option>
            </Select>
          )}
        </Field>
      </div>
      <Field label={form.type === 'HACKATHON' ? 'Hackathon name' : 'Project name'} error={errors.eventName} required>
        {(f) => <Input {...f} value={form.eventName} onChange={(e) => set('eventName', e.target.value)} placeholder={form.type === 'HACKATHON' ? 'e.g. Microland Hackathon 2026' : 'e.g. Campus carpool app'} />}
      </Field>
      <Field label="Description" error={errors.description} hint={`${form.description.length}/2000`} required>
        {(f) => <Textarea {...f} maxLength={2000} rows={4} value={form.description} onChange={(e) => set('description', e.target.value)} placeholder="What are you building and who do you need?" />}
      </Field>
      <Field label="Required technologies" hint="Used for matching and AI recommendations.">
        {(f) => <TagInput id={f.id} value={form.requiredSkills} onChange={(v) => set('requiredSkills', v)} suggestions={TECHNOLOGIES} formatLabel={techLabel} placeholder="React, Node.js…" />}
      </Field>
      <Field label="Required roles">
        {(f) => <TagInput id={f.id} value={form.requiredRoles} onChange={(v) => set('requiredRoles', v)} suggestions={ROLE_SUGGESTIONS} max={10} placeholder="Frontend Developer, Pitch Lead…" />}
      </Field>
      <div className="grid gap-4 sm:grid-cols-3">
        <Field label="Maximum team size" error={errors.maxSize} required>
          {(f) => <Input {...f} type="number" inputMode="numeric" min={Math.max(2, minSize ?? 2)} max={10} value={form.maxSize} onChange={(e) => set('maxSize', e.target.value)} />}
        </Field>
        <Field label="Deadline" error={errors.deadline} required>
          {(f) => <Input {...f} type="datetime-local" value={form.deadline} onChange={(e) => set('deadline', e.target.value)} />}
        </Field>
        <Field label="Availability needed">
          {(f) => (
            <Select {...f} value={form.availabilityRequirement.commitment} onChange={(e) => set('availabilityRequirement', { ...form.availabilityRequirement, commitment: e.target.value })}>
              <option value="FLEXIBLE">Flexible</option>
              <option value="FULL_TIME">Full-time</option>
              <option value="PART_TIME">Part-time</option>
              <option value="WEEKENDS">Weekends</option>
            </Select>
          )}
        </Field>
      </div>
      <Field label="Availability note">
        {(f) => <Input {...f} maxLength={200} value={form.availabilityRequirement.note} onChange={(e) => set('availabilityRequirement', { ...form.availabilityRequirement, note: e.target.value })} placeholder="e.g. Available on Saturday 10am–10pm" />}
      </Field>
      <Field label="External hackathon / project link" error={errors.externalLink}>
        {(f) => <Input {...f} type="url" inputMode="url" placeholder="https://…" value={form.externalLink} onChange={(e) => set('externalLink', e.target.value)} />}
      </Field>
      <Button type="submit" size="lg" className="w-full sm:w-auto" disabled={busy}>
        {busy ? 'Saving…' : submitLabel}
      </Button>
    </form>
  );
}
