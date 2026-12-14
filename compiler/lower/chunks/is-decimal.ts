/** Whether a text is a finite decimal as numeric_out prints one: `-`, digits, and maybe `.` and digits. */
export const isDecimal = (text: string): boolean => /^-?\d+(?:\.\d+)?$/.test(text)
