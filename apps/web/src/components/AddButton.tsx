import { ActionIcon, Button } from '@mantine/core'
import { AddIcon } from '../icons'

/**
 * The button that submits an "add one" row (a new trick, a link, a related
 * trick): a plus icon on a phone, where the row's fields need the width,
 * and the labelled button from `sm` up. Every such row uses this, so they
 * sit and read alike. It submits its form, or runs `onClick` for a row
 * that is not one.
 */
export function AddButton({
  label,
  size = 'md',
  variant = 'filled',
  onClick,
  disabled,
  loading,
}: {
  /** What it adds, as the labelled button reads and as the icon is named: "Add link". */
  label: string
  /** 'xs' beside small fields (an inline form), 'md' beside default ones. */
  size?: 'xs' | 'md'
  variant?: 'filled' | 'light'
  onClick?: () => void
  disabled?: boolean
  loading?: boolean
}) {
  const type = onClick ? 'button' : 'submit'
  return (
    <>
      <Button
        type={type}
        size={size}
        variant={variant}
        visibleFrom="sm"
        onClick={onClick}
        disabled={disabled}
        loading={loading}
      >
        {label}
      </Button>
      <ActionIcon
        type={type}
        size={size === 'xs' ? 'input-xs' : 'input-sm'}
        variant={variant}
        hiddenFrom="sm"
        aria-label={label}
        onClick={onClick}
        disabled={disabled}
        loading={loading}
      >
        <AddIcon size={size === 'xs' ? 14 : 18} />
      </ActionIcon>
    </>
  )
}
