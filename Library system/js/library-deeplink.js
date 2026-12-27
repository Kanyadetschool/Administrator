// Library deep-link router
// -------------------------------------------------------------------------
// library.html switches pages purely by click: app.js's navLinks handler
// reads data-page off the clicked <li> and calls showPage() + setActiveLink().
// Nothing reads the URL, so an external link like
//   .../library.html#fines
// lands on the Dashboard regardless — the target <div id="fines" class="page">
// exists but never gets .active.
//
// This adds the missing entry point, without touching app.js: on load (and on
// any later hash change) it finds the nav item whose data-page matches the
// hash and clicks it, so the app's own handlers do the actual switching. That
// keeps every side effect app.js attaches to navigation — e.g. showPage()'s
// studentManager.ensureLoaded() on the Students page — instead of duplicating
// them here and drifting.
//
// Install: add this line to library.html's script list, AFTER ./js/app.js:
//     <script src="./js/library-deeplink.js"></script>
//
// Valid hashes are the data-page values already in the sidebar:
//   dashboard, books, students, issuance, reports, classLibrary,
//   reservations, bookRequests, fines, bookCondition, advancedAnalytics,
//   studentPortal, messages
(function () {
    function routeFromHash() {
        const raw = (location.hash || '').replace(/^#/, '').trim();
        if (!raw) return null;
        const queryIndex = raw.indexOf('?');
        return {
            page: raw.split(/[?&]/)[0],
            filter: queryIndex < 0 ? '' : new URLSearchParams(raw.slice(queryIndex + 1)).get('filter') || ''
        };
    }

    function applyIssuanceFilter(route) {
        if (route.page !== 'issuance' || !route.filter) return;
        const filter = document.getElementById('issuanceStatusFilter');
        if (!filter || !Array.from(filter.options).some(option => option.value === route.filter)) return;
        filter.value = route.filter;
        if (window.issuanceManager && typeof window.issuanceManager.applyFilters === 'function') {
            window.issuanceManager.applyFilters();
        }
    }

    function openFromHash() {
        const route = routeFromHash();
        if (!route) return;

        const link = document.querySelector(`.nav-links li[data-page="${CSS.escape(route.page)}"]`);
        if (link) {
            // Let app.js's own click handler do the work.
            link.click();
            applyIssuanceFilter(route);
            return;
        }

        // The sidebar entry may be hidden for this role (library.html gates a
        // few items). Fall back to switching the page directly if the target
        // section exists at all.
        const target = document.getElementById(route.page);
        if (target && target.classList.contains('page') && typeof showPage === 'function') {
            showPage(route.page);
            applyIssuanceFilter(route);
        }
    }

    // app.js wires its nav handlers at parse time and DashboardManager starts
    // on DOMContentLoaded, so run just after that to be sure the links exist.
    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', () => setTimeout(openFromHash, 0));
    } else {
        setTimeout(openFromHash, 0);
    }

    window.addEventListener('hashchange', openFromHash);
})();