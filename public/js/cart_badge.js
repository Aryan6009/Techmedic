// public/js/cart-badge.js

function updateCartBadge(count) {
  const desktopBadge = document.getElementById('cart-count');
  const mobileBadge = document.getElementById('mobile-cart-count');

  if (desktopBadge) {
    if (count > 0) {
      desktopBadge.textContent = count;
      desktopBadge.style.display = 'inline-flex';
    } else {
      desktopBadge.style.display = 'none';
    }
  }

  if (mobileBadge) {
    if (count > 0) {
      mobileBadge.textContent = count;
      mobileBadge.style.display = 'inline-flex';
    } else {
      mobileBadge.style.display = 'none';
    }
  }
}
