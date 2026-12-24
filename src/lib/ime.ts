import type { KeyboardEvent } from 'react'

/** 注音等輸入法選字時按的 Enter。Safari 會在選字結束後才送出，只能靠 keyCode 229 辨認 */
export const isComposingKey = (e: KeyboardEvent) => e.nativeEvent.isComposing || e.keyCode === 229
