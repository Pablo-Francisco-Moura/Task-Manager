export interface IFormChoiceField {
  label: string;
  value: string;
  inputId: string;
  options: Array<{ value: string; label: string }>;
  defaultValue: string;
}

export interface IFormDueDateField {
  label: string;
  inputId: string;
  dateLabel: string;
  timeLabel: string;
  timeInputId: string;
  defaultTime: string;
  defaultValue: string;
  dateRequiredMessage: string;
  dateError?: string;
}

export interface IFormDescriptionField {
  label: string;
  inputId: string;
  maxLength: number;
  placeholder: string;
}
