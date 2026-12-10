'use strict';
// Objednávkový formulář (4 kroky). Není v index.html, aby se nepropisoval do kódu hlavní stránky
// pro vyhledávače. Musí se načíst PŘED shop.js, který na jeho prvky rovnou navazuje.
document.getElementById('notification').insertAdjacentHTML('beforebegin', `
<div class="modal-overlay" id="checkoutModal">
  <div class="modal">
    <button class="modal-close" data-action="closeCheckout" aria-label="Zavřít"><svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true"><path d="M2 2l10 10M12 2L2 12" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg></button>

    <div id="stepsHead">
      <div class="steps-indicator">
        <div class="step-dot active" id="dot1">1</div><div class="step-line" id="line1"></div>
        <div class="step-dot" id="dot2">2</div><div class="step-line" id="line2"></div>
        <div class="step-dot" id="dot3">3</div><div class="step-line" id="line3"></div>
        <div class="step-dot" id="dot4">4</div>
      </div>
      <div class="steps-labels"><span>Kontakt</span><span>Doprava</span><span>Platba</span><span>Shrnutí</span></div>
    </div>

    <!-- KROK 1 -->
    <div class="modal-step active" id="step1">
      <h2 class="modal-step-title">Kontaktní údaje</h2>
      <p class="modal-step-sub">Kam vám mám šperk poslat?</p>
      <div class="form-row">
        <div class="form-group"><label for="f_jmeno">Jméno *</label><input type="text" id="f_jmeno" autocomplete="given-name" placeholder="Jana"></div>
        <div class="form-group"><label for="f_prijmeni">Příjmení *</label><input type="text" id="f_prijmeni" autocomplete="family-name" placeholder="Nováková"></div>
      </div>
      <div class="form-row">
        <div class="form-group"><label for="f_email">E-mail *</label><input type="email" id="f_email" autocomplete="email" placeholder="jana@email.cz"></div>
        <div class="form-group"><label for="f_telefon">Telefon *</label><input type="tel" id="f_telefon" autocomplete="tel" placeholder="+420 777 123 456"></div>
      </div>
      <div class="form-row single">
        <div class="form-group"><label for="f_ulice">Ulice a číslo popisné *</label><input type="text" id="f_ulice" autocomplete="street-address" placeholder="Náměstí Míru 12"></div>
      </div>
      <div class="form-row">
        <div class="form-group"><label for="f_mesto">Město *</label><input type="text" id="f_mesto" autocomplete="address-level2" placeholder="Praha"></div>
        <div class="form-group"><label for="f_psc">PSČ *</label><input type="text" id="f_psc" autocomplete="postal-code" placeholder="110 00"></div>
      </div>
      <div class="form-row single">
        <div class="form-group"><label for="f_zeme">Země *</label>
          <select id="f_zeme"><option value="CZ">Česká republika</option><option value="SK">Slovensko</option></select>
        </div>
      </div>
      <div class="hp" aria-hidden="true"><label for="f_website">Web</label><input type="text" id="f_website" tabindex="-1" autocomplete="off"></div>
      <div class="form-row single">
        <div class="form-group"><label for="f_poznamka">Poznámka k objednávce</label><textarea id="f_poznamka" placeholder="Např. preferované výdejní místo, věnování k dárku…"></textarea></div>
      </div>
      <div class="modal-nav">
        <button class="btn-next" data-action="goToStep2">Pokračovat k dopravě →</button>
      </div>
    </div>

    <!-- KROK 2 -->
    <div class="modal-step" id="step2">
      <h2 class="modal-step-title">Způsob doručení</h2>
      <p class="modal-step-sub">Zvolte, jak chcete šperk dostat</p>
      <div class="opt-list" id="shippingOptions"></div>
      <div class="order-summary" id="orderSummaryStep2"></div>
      <div class="modal-nav">
        <button class="btn-back" data-action="goToStep" data-arg="1">← Zpět</button>
        <button class="btn-next" id="btnStep2Next" data-action="goToStep3" disabled>Pokračovat k platbě →</button>
      </div>
    </div>

    <!-- KROK 3 -->
    <div class="modal-step" id="step3">
      <h2 class="modal-step-title">Způsob platby</h2>
      <p class="modal-step-sub">Šperk odešlu, jakmile dorazí platba</p>
      <div class="opt-list">
        <div class="opt" id="pay_card" hidden data-action="selectPayment" data-arg="card">
          <div class="opt-radio"></div>
          <div class="opt-info"><div class="opt-name">Platební karta online</div><div class="opt-desc">Visa, Mastercard, Apple Pay, Google Pay · zabezpečeno přes Stripe</div></div>
          <div class="opt-price">0 Kč</div>
        </div>
        <div class="opt" id="pay_transfer" data-action="selectPayment" data-arg="transfer">
          <div class="opt-radio"></div>
          <div class="opt-info"><div class="opt-name">Bankovní převod předem</div><div class="opt-desc">Po objednání uvidíte QR kód a platební údaje, přijdou vám i e-mailem</div></div>
          <div class="opt-price">0 Kč</div>
        </div>
      </div>
      <div class="order-summary" id="orderSummaryStep3"></div>
      <div class="modal-nav">
        <button class="btn-back" data-action="goToStep" data-arg="2">← Zpět</button>
        <button class="btn-next" id="btnStep3Next" data-action="goToStep4" disabled>Pokračovat ke shrnutí →</button>
      </div>
    </div>

    <!-- KROK 4 -->
    <div class="modal-step" id="step4">
      <h2 class="modal-step-title">Shrnutí objednávky</h2>
      <p class="modal-step-sub">Zkontrolujte prosím všechny údaje</p>
      <div class="review-section"><h4>Doručovací údaje <span class="review-edit" data-action="goToStep" data-arg="1">Upravit</span></h4><div class="review-block" id="reviewContact"></div></div>
      <div class="review-section"><h4>Doprava <span class="review-edit" data-action="goToStep" data-arg="2">Upravit</span></h4><div class="review-block" id="reviewShipping"></div></div>
      <div class="review-section"><h4>Platba <span class="review-edit" data-action="goToStep" data-arg="3">Upravit</span></h4><div class="review-block" id="reviewPayment"></div></div>
      <div class="review-section" id="wrapReview"><h4>Dárkové zabalení</h4>
        <div class="wrap-box">
          <label class="wrap-check"><input type="checkbox" id="f_wrap2"> <span>Dárkově zabalit</span> <span class="wrap-price" id="wrapPriceLabel2"></span></label>
          <div id="wrapMsgWrap2" hidden>
            <label class="sr-only" for="f_wrapMsg2">Vzkaz na přáníčko</label>
            <textarea id="f_wrapMsg2" maxlength="200" rows="2" placeholder="Vzkaz na přáníčko (nepovinné)"></textarea>
          </div>
        </div>
      </div>
      <div class="review-section" id="couponReview"><h4>Slevový kód</h4>
        <div class="voucher-row">
          <label class="sr-only" for="f_coupon">Slevový kód</label>
          <input id="f_coupon" maxlength="20" autocomplete="off" spellcheck="false" placeholder="např. JARO10">
          <button type="button" class="btn-back" id="btnCoupon" data-action="applyCoupon">Uplatnit</button>
        </div>
        <p class="voucher-msg" id="couponMsg" role="status" aria-live="polite"></p>
      </div>
      <div class="review-section"><h4>Dárkový poukaz</h4>
        <div class="voucher-row">
          <label class="sr-only" for="f_voucher">Kód dárkového poukazu</label>
          <input id="f_voucher" maxlength="20" autocomplete="off" spellcheck="false" placeholder="např. ABCD-EFGH-JKMN">
          <button type="button" class="btn-back" id="btnVoucher" data-action="applyVoucher">Uplatnit</button>
        </div>
        <p class="voucher-msg" id="voucherMsg" role="status" aria-live="polite"></p>
      </div>
      <div class="review-section"><h4>Šperky</h4><div class="order-summary" id="orderSummaryFinal"></div></div>
      <fieldset class="pearl-pick" id="pearlPick" hidden>
        <legend>Perličky za dárkový poukaz</legend>
        <label><input type="radio" name="pearlsFor" value="gift" checked> Darovat s poukazem (dostane je ten, kdo poukazem zaplatí)</label>
        <label><input type="radio" name="pearlsFor" value="me"> Připsat mně</label>
      </fieldset>
      <label class="consent" id="consentWrap"><input type="checkbox" id="f_souhlas"> Souhlasím s <a href="/obchodni-podminky" target="_blank" rel="noopener">obchodními podmínkami</a> a beru na vědomí <a href="/ochrana-osobnich-udaju" target="_blank" rel="noopener">zásady ochrany osobních údajů</a>.</label>
      <div class="modal-nav">
        <button class="btn-back" data-action="goToStep" data-arg="3">← Zpět</button>
        <button class="btn-next" id="btnConfirm" data-action="confirmOrder">✓ Objednat s povinností platby</button>
      </div>
    </div>

    <!-- HOTOVO -->
    <div class="modal-step" id="stepSuccess">
      <div class="success-screen">
        <svg class="van-scene" viewBox="0 0 320 110" role="img" aria-label="Dodávka naloží balíčky a vyjede s nimi k vám">
          <line class="van-road" x1="0" y1="90" x2="320" y2="90"/>
          <g class="van">
            <path class="van-bed" d="M8 38v34h104V38h-6v28H14V38z"/>
            <rect class="van-chassis" x="8" y="64" width="158" height="9" rx="3"/>
            <path class="van-cab" d="M112 36h26l24 20v10h-50z"/>
            <path class="van-window" d="M120 42h15l12 12h-27z"/>
            <g class="van-box van-box1"><rect x="16" y="50" width="24" height="20" rx="2"/><path d="M28 50v20M16 60h24"/></g>
            <g class="van-box van-box2"><rect x="44" y="50" width="24" height="20" rx="2"/><path d="M56 50v20M44 60h24"/></g>
            <g class="van-box van-box3"><rect x="30" y="30" width="24" height="20" rx="2"/><path d="M42 30v20M30 40h24"/></g>
            <g class="van-wheel"><circle cx="40" cy="76" r="11"/><circle class="van-hub" cx="40" cy="76" r="4"/><path d="M40 68v16M32 76h16"/></g>
            <g class="van-wheel"><circle cx="138" cy="76" r="11"/><circle class="van-hub" cx="138" cy="76" r="4"/><path d="M138 68v16M130 76h16"/></g>
          </g>
        </svg>
        <h2 class="success-title">Děkuji za objednávku!</h2>
        <p class="success-sub" id="successText">Potvrzení jsem odeslala na váš e-mail. Brzy se vám ozvu ohledně odeslání.</p>
        <div class="success-order-num">Číslo objednávky: <span id="successOrderNum">#SA-000000</span></div>
        <div class="bank-box" id="bankBox" hidden></div>
        <button class="btn-primary" data-action="closeCheckout">Zpět do obchodu</button>
        <p class="success-withdraw"><a href="/odstoupeni" id="successWithdraw">Odstoupit od smlouvy</a> můžete do 14 dnů od převzetí zásilky.</p>
      </div>
    </div>

    <!-- PŘESMĚROVÁNÍ NA STRIPE -->
    <div class="modal-step" id="stepLoading">
      <div class="stripe-loading">
        <div class="spinner"></div>
        <p style="color:var(--text-light);font-size:.88rem;">Za chvilku vás přesměruji na platbu…</p>
      </div>
    </div>
  </div>
</div>
`);
