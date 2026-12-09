"""Member orders and points shared by the shop and the club room."""
from werkzeug.exceptions import BadRequest


def balance(c, uid):
    return c.execute('SELECT coalesce(sum(amount),0) FROM ledger WHERE user_id=?', (uid,)).fetchone()[0]


def catalog(c):
    return c.execute('SELECT id,name,cost,stock FROM rewards WHERE deleted=0 AND cost>0 ORDER BY id DESC').fetchall()


def orders(c, uid):
    return c.execute('''SELECT x.*,r.name FROM redemptions x JOIN rewards r ON r.id=x.reward_id
        WHERE x.user_id=? ORDER BY x.id DESC''', (uid,)).fetchall()


def redeem(c, uid, reward_id, stamp, expected_cost=None):
    reward = c.execute('SELECT * FROM rewards WHERE id=? AND deleted=0', (reward_id,)).fetchone()
    if not reward or reward['cost'] < 1 or reward['stock'] < 1:
        raise BadRequest('这件礼品已经兑完或下架了。')
    if expected_cost is not None and reward['cost'] != expected_cost:
        raise BadRequest('礼品所需积分已变，请按商城现价重新选择。')
    if balance(c, uid) < reward['cost']:
        raise BadRequest('可用积分不足。')
    c.execute('UPDATE rewards SET stock=stock-1 WHERE id=?', (reward_id,))
    order = c.execute('INSERT INTO redemptions(user_id,reward_id,cost,created) VALUES(?,?,?,?)',
                      (uid, reward_id, reward['cost'], stamp)).lastrowid
    c.execute("INSERT INTO ledger(user_id,amount,note,created,category) VALUES(?,?,?,?,'redemption')",
              (uid, -reward['cost'], '兑换 '+reward['name'], stamp))
    return order


def cancel(c, uid, order_id, stamp):
    order = c.execute('SELECT * FROM redemptions WHERE id=? AND user_id=?', (order_id, uid)).fetchone()
    if not order or order['status'] != 'pending':
        raise BadRequest('只有本人待领取的兑换可以取消。')
    c.execute("UPDATE redemptions SET status='rejected' WHERE id=?", (order_id,))
    c.execute('UPDATE rewards SET stock=stock+1 WHERE id=?', (order['reward_id'],))
    c.execute("INSERT INTO ledger(user_id,amount,note,created,category) VALUES(?,?,?,?,'redemption')",
              (uid, order['cost'], '取消兑换退回', stamp))
    return order['cost']
