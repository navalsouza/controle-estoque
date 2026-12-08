import sqlite3
from pathlib import Path
c=sqlite3.connect(':memory:')
c.executescript(Path(__file__).with_name('schema.sql').read_text())
c.execute("INSERT INTO stock_users VALUES ('u','Usuario','usuario',1,0,'{}',0)")
c.execute("INSERT INTO stock_state VALUES (1,0,'{}')")
n=0
for sql in ["INSERT INTO stock_state VALUES (2,0,'{}')","UPDATE stock_state SET revision=-1","UPDATE stock_state SET payload='bad'","UPDATE stock_users SET username='Alterado',revision=1","UPDATE stock_users SET subject='x',revision=1","UPDATE stock_users SET active=0","DELETE FROM stock_users","INSERT INTO stock_users VALUES ('v','usuario','usuario',1,0,'{}',0)","UPDATE stock_users SET role='invalid',revision=1","UPDATE stock_users SET active=2,revision=1","UPDATE stock_users SET permissions='bad',revision=1"]:
    try: c.execute(sql)
    except sqlite3.IntegrityError: n+=1
    else: raise AssertionError(sql)
assert c.execute("UPDATE stock_state SET revision=revision+1 WHERE id=1 AND revision=0 AND EXISTS(SELECT 1 FROM stock_users WHERE subject='u' AND revision=0 AND active=1)").rowcount==1
assert c.execute("UPDATE stock_state SET revision=revision+1 WHERE id=1 AND revision=0").rowcount==0
c.execute("UPDATE stock_users SET active=0,revision=1 WHERE subject='u'")
assert c.execute("UPDATE stock_state SET revision=revision+1 WHERE id=1 AND revision=1 AND EXISTS(SELECT 1 FROM stock_users WHERE subject='u' AND revision=0 AND active=1)").rowcount==0
print('SQLite:',n,'restrições aprovadas + 3 testes de revisão e inativação')
