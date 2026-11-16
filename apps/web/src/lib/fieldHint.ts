/**
 * The ids that tie a field to its FieldLabel: spread `fieldHintProps(id)`
 * on the field and pass FieldLabel the same id, so the label names the
 * field. The hint describes the info button rather than the field: Mantine
 * sets a field's aria-describedby itself, for its description and error.
 */
export const fieldLabelId = (fieldId: string) => `${fieldId}-label`
export const fieldHintId = (fieldId: string) => `${fieldId}-hint`

export const fieldHintProps = (fieldId: string) => ({
  id: fieldId,
  'aria-labelledby': fieldLabelId(fieldId),
})
