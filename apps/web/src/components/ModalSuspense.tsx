import { Center, Loader } from '@mantine/core'
import { Suspense, type ReactNode } from 'react'

/** Holds a dialog open at about a form's height while the form's code arrives (lazyForms.ts). */
export function ModalSuspense({ children }: { children: ReactNode }) {
  return (
    <Suspense
      fallback={
        <Center mih={240}>
          <Loader />
        </Center>
      }
    >
      {children}
    </Suspense>
  )
}
