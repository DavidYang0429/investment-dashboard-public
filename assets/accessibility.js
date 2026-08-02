'use strict';

// Shared dialog and keyboard behavior for the single-page dashboard.
(() => {
    const overviewEye = document.getElementById('eyeOverview');
    const overviewActions = document.getElementById('hdrOverview');
    if (overviewEye && overviewActions) overviewActions.appendChild(overviewEye);

    const overlays = [...document.querySelectorAll('.overlay')];
    const previousFocus = new WeakMap();
    const requiredControlIds = new Set([
        'fSymbol','fQty','fPrice','fDate',
        'wlKind','wlName','wlSymbol','wlQuantity','wlCostPrice','wlPrincipal','wlCurrentValue','wlStart','wlTxProduct','wlTxQuantity','wlTxPrice','wlTxDate',
        'svType','svCurrency','svCountry','svBank','svPrincipal','svRate','svStart',
        'expenseAccount','expenseAmount','expenseDate','expenseCategory','expenseMerchant',
        'authEmail','authPassword','crSymbol','crQty','crPrice','crDate',
    ]);

    overlays.forEach((overlay, index) => {
        const modal = overlay.querySelector('.modal');
        overlay.setAttribute('aria-hidden', overlay.classList.contains('open') ? 'false' : 'true');
        if (modal) {
            modal.setAttribute('role', 'dialog');
            modal.setAttribute('aria-modal', 'true');
            const title = modal.querySelector('h2');
            if (title) {
                if (!title.id) title.id = `dialogTitle${index + 1}`;
                modal.setAttribute('aria-labelledby', title.id);
            }
        }

        overlay.querySelectorAll('.modal-close').forEach(button => {
            button.type = 'button';
            if (!button.getAttribute('aria-label')) {
                button.setAttribute('aria-label', currentLang === 'en' ? 'Close dialog' : '关闭弹窗');
            }
        });

        overlay.querySelectorAll('.fgroup').forEach((group, fieldIndex) => {
            const label = group.querySelector(':scope > label');
            const control = group.querySelector(':scope > input, :scope > select, :scope > textarea');
            if (!label || !control) return;
            if (!control.id) control.id = `dialog${index + 1}Field${fieldIndex + 1}`;
            if (!label.htmlFor) label.htmlFor = control.id;
            if (requiredControlIds.has(control.id)) {
                control.required = true;
                control.setAttribute('aria-required', 'true');
                label.classList.add('required-field');
            }
        });

        overlay.querySelectorAll('.tabs').forEach(tablist => {
            tablist.setAttribute('role', 'tablist');
            tablist.querySelectorAll('.tab-btn').forEach(tab => {
                tab.setAttribute('role', 'tab');
                const syncSelected = () => {
                    const selected = tab.classList.contains('on-buy')
                        || tab.classList.contains('on-sell')
                        || tab.classList.contains('active');
                    tab.setAttribute('aria-selected', selected ? 'true' : 'false');
                    tab.tabIndex = selected ? 0 : -1;
                };
                syncSelected();
                new MutationObserver(syncSelected).observe(tab, {
                    attributes: true,
                    attributeFilter: ['class'],
                });
            });
        });

        new MutationObserver(() => {
            const isOpen = overlay.classList.contains('open');
            overlay.setAttribute('aria-hidden', isOpen ? 'false' : 'true');
            document.body.classList.toggle(
                'dialog-open',
                overlays.some(item => item.classList.contains('open')),
            );
            if (isOpen) {
                previousFocus.set(overlay, document.activeElement);
                requestAnimationFrame(() => {
                    const target = overlay.querySelector(
                        'input:not([disabled]), select:not([disabled]), textarea:not([disabled]), button:not([disabled])',
                    );
                    target?.focus({ preventScroll: true });
                });
            } else {
                previousFocus.get(overlay)?.focus?.({ preventScroll: true });
            }
        }).observe(overlay, { attributes: true, attributeFilter: ['class'] });
    });

    document.querySelectorAll('.investment-subnav, .hp-subtabs, .stock-workspace-nav').forEach(tablist => {
        tablist.setAttribute('role', 'tablist');
        tablist.querySelectorAll('button[role="tab"], button').forEach(tab => {
            tab.setAttribute('role', 'tab');
            const syncSelected = () => {
                const selected = tab.classList.contains('active');
                tab.setAttribute('aria-selected', selected ? 'true' : 'false');
                tab.tabIndex = selected ? 0 : -1;
            };
            syncSelected();
            new MutationObserver(syncSelected).observe(tab, {
                attributes: true,
                attributeFilter: ['class'],
            });
        });
    });

    document.addEventListener('keydown', event => {
        const activeTab = event.target.closest?.('[role="tab"]');
        const tablist = activeTab?.closest?.('[role="tablist"]');
        if (tablist && ['ArrowLeft','ArrowRight','Home','End'].includes(event.key)) {
            const tabs = [...tablist.querySelectorAll('[role="tab"]:not([disabled])')]
                .filter(tab => tab.offsetParent !== null);
            const index = tabs.indexOf(activeTab);
            if (index >= 0 && tabs.length) {
                event.preventDefault();
                const nextIndex = event.key === 'Home' ? 0
                    : event.key === 'End' ? tabs.length - 1
                    : (index + (event.key === 'ArrowRight' ? 1 : -1) + tabs.length) % tabs.length;
                tabs[nextIndex].focus();
                tabs[nextIndex].click();
                return;
            }
        }

        const openOverlay = [...overlays].reverse().find(overlay => overlay.classList.contains('open'));
        if (!openOverlay) return;
        if (event.key === 'Escape') {
            event.preventDefault();
            openOverlay.querySelector('.modal-close')?.click();
            return;
        }
        if (event.key !== 'Tab') return;
        const focusable = [...openOverlay.querySelectorAll(
            'button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [href], [tabindex]:not([tabindex="-1"])',
        )].filter(element => element.offsetParent !== null);
        if (!focusable.length) return;
        const first = focusable[0];
        const last = focusable[focusable.length - 1];
        if (event.shiftKey && document.activeElement === first) {
            event.preventDefault();
            last.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
            event.preventDefault();
            first.focus();
        }
    });

    document.addEventListener('click', event => {
        document.querySelectorAll('details[open].return-method-details, details[open].section-more').forEach(details => {
            if (!details.contains(event.target)) details.removeAttribute('open');
        });
    });
})();
