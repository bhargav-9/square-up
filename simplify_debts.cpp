// Simplify debts: the fewest payments that settle a group.
// Input: number of people, then "name balance" on each line.
// Plus balance = gets money back, minus balance = has to pay.
#include <bits/stdc++.h>
using namespace std;
typedef long long ll;

struct Person  { string name; ll bal; };
struct Payment { string from, to; ll amt; };

bool byBal(const Person& a, const Person& b) { return a.bal < b.bal; }

// Largest debtor pays largest creditor until everyone is at zero.
vector<Payment> greedy(vector<Person> p) {
    vector<Payment> ans;
    while (true) {
        auto lo = min_element(p.begin(), p.end(), byBal);   // owes the most
        auto hi = max_element(p.begin(), p.end(), byBal);   // is owed the most
        if (lo->bal == 0) return ans;
        ll amt = min(-lo->bal, hi->bal);
        ans.push_back({lo->name, hi->name, amt});
        lo->bal += amt;
        hi->bal -= amt;
    }
}

// Fewest payments = people - (most groups whose balances add up to zero).
vector<Payment> simplify(vector<Person> all) {
    vector<Person> p;                                // 1. drop people at zero
    for (auto& x : all) if (x.bal != 0) p.push_back(x);
    int n = p.size();
    if (n == 0) return {};
    if (n > 16) return greedy(p);                    // too many subsets to check

    // 2. score every subset: each bit of m says whether that person is in it
    vector<ll> sum(1 << n, 0);                       // total balance of the subset
    vector<int> best(1 << n, 0), last(1 << n, 0);    // most zero groups, person to remove
    for (int m = 1; m < (1 << n); m++) {
        int most = -1;
        for (int i = 0; i < n; i++) {
            if (!(m >> i & 1)) continue;
            int rest = m ^ (1 << i);                 // the subset without person i
            sum[m] = sum[rest] + p[i].bal;
            if (best[rest] > most) { most = best[rest]; last[m] = i; }
        }
        best[m] = most + (sum[m] == 0);
    }

    // 3. trace the groups back and settle each one on its own
    vector<Payment> ans;
    vector<Person> group;
    for (int m = (1 << n) - 1; m > 0; ) {
        int i = last[m];
        group.push_back(p[i]);
        m ^= 1 << i;
        if (sum[m] == 0) {                           // the people removed form a full group
            for (auto& x : greedy(group)) ans.push_back(x);
            group.clear();
        }
    }
    stable_sort(ans.begin(), ans.end(), [](const Payment& a, const Payment& b) { return a.amt > b.amt; });
    return ans;
}

int main() {
    int n;
    cin >> n;
    vector<Person> p(n);
    ll total = 0;
    for (auto& x : p) { cin >> x.name >> x.bal; total += x.bal; }
    if (!cin || total != 0) { cout << "Check the input: balances must add up to zero\n"; return 1; }

    auto ans = simplify(p);
    cout << ans.size() << " payments\n";
    for (auto& x : ans) cout << x.from << " pays " << x.to << " " << x.amt << "\n";
}
