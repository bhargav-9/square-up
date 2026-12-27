// Simplify debts with a greedy method: the largest debtor pays the largest creditor.
// Input: number of people, then "name balance" on each line.
// Plus balance = gets money back, minus balance = has to pay.
#include <bits/stdc++.h>
using namespace std;
typedef long long ll;

struct Person  { string name; ll bal; };
struct Payment { string from, to; ll amt; };

bool byBal(const Person& a, const Person& b) { return a.bal < b.bal; }

// Each payment brings at least one person to zero, so n people need at most n - 1.
vector<Payment> simplify(vector<Person> p) {
    vector<Payment> ans;
    while (!p.empty()) {
        auto lo = min_element(p.begin(), p.end(), byBal);   // owes the most
        auto hi = max_element(p.begin(), p.end(), byBal);   // is owed the most
        if (lo->bal == 0) break;                            // everyone is settled
        ll amt = min(-lo->bal, hi->bal);
        ans.push_back({lo->name, hi->name, amt});
        lo->bal += amt;
        hi->bal -= amt;
    }
    // show the largest payments first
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
