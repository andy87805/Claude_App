/** 建立者證明「我是我」的唯一方法，伺服器只存雜湊，之後查不到 */
export function RecoveryCode({ code }: { code: string }) {
  return (
    <section className="tile stack yellow">
      <h2>你的救援碼</h2>
      <p className="code" data-testid="recovery">{code}</p>
      <p>請截圖保存，這組碼只顯示這一次，家人不需要它。</p>
      <p>換手機，或手機把這個網站的資料清掉時，點一次邀請連結、選自己的名字，再輸入這組碼就能回來。iPhone 太久沒打開網站，也可能會自動清掉。</p>
    </section>
  )
}
