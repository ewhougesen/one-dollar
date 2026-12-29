"""Read-only public-chain indexer. Keep only aggregate amounts and processed heights."""
from datetime import datetime, timezone
from decimal import Decimal
import json
from pathlib import Path
import sys
import time
from urllib.request import Request, urlopen

START = int(datetime.fromisoformat('2026-12-29T00:30:17+00:00').timestamp())
BTC = 'bc1qxtakc88se9mec76j9qe3myckm55hr2gelyqgkm'
ETH = '0xd3C65bD82ceC9fe968ECA95F5B2aCbe62586d20d'
SOL = 'AHaJUbJgsyu7xgTXoDpReNdPg5kbWW5QEGxU37665onT'
SCALE = {'btc':10**8, 'eth':10**18, 'sol':10**9}

def request(url, payload=None):
    data = json.dumps(payload).encode() if payload else None
    headers = {'User-Agent':'CollegeFundTracker/1.0', 'Accept':'application/json'}
    if payload:
        headers['Content-Type'] = 'application/json'
    with urlopen(Request(url, data=data, headers=headers), timeout=18) as response:
        return json.load(response)

def rpc(urls, method, params):
    for url in urls * 2:
        try:
            j = request(url, dict(jsonrpc='2.0',id=1,method=method,params=params))
            if j.get('result') is not None:
                return j['result']
        except (OSError,ValueError):
            pass
        time.sleep(1)
    raise RuntimeError(f'{method} unavailable')

def bitcoin_value(tx):
    # Exclude wallet change when spending.
    if any((v.get('prevout') or {}).get('scriptpubkey_address')==BTC for v in tx['vin']):
        return 0
    return sum(v['value'] for v in tx['vout'] if v.get('scriptpubkey_address')==BTC)

def bitcoin(last):
    cursor=''
    while True:
        for host in ['mempool.space','blockstream.info']:
            try:
                rows=request(f'https://{host}/api/address/{BTC}/txs/chain{cursor}')
                if isinstance(rows,list): break
            except (OSError,ValueError):
                continue
        else: raise RuntimeError('No Bitcoin explorer available')
        for tx in rows:
            status=tx['status']
            if not status['confirmed']: continue
            if status['block_height']<=last: return
            if status['block_time']>=START:
                yield status['block_height'],tx['txid'],bitcoin_value(tx)
        if len(rows)<25 or rows[-1]['status']['block_time']<START-7200: return
        cursor='/'+rows[-1]['txid']

def ethereum(last):
    cursor=''
    while True:
        page=request(f'https://api.blockcypher.com/v1/eth/main/addrs/{ETH}/full?limit=50{cursor}')
        if 'error' in page or page['address'].lower()!=ETH.lower(): raise ValueError('ETH lookup')
        if not page['n_tx']: return
        txs=[t for t in page['txs'] if t.get('confirmations',0)>0]
        if not txs: return
        for t in txs:
            height=t['block_height']
            if height<=last: continue
            when=datetime.fromisoformat(t['confirmed'].replace('Z','+00:00')).timestamp()
            if when<START: continue
            txid='0x'+t['hash'].removeprefix('0x')
            urls=['https://ethereum-rpc.publicnode.com','https://eth.drpc.org']
            tx=rpc(urls,'eth_getTransactionByHash',[txid])
            value=0
            if (tx.get('to') or '').lower()==ETH.lower() and tx['from'].lower()!=ETH.lower() and int(tx['value'],16)>0:
                receipt=rpc(urls,'eth_getTransactionReceipt',[txid])
                if int(receipt['status'],16)==1: value=int(tx['value'],16)
            yield height,txid,value
        bottom=min(t['block_height'] for t in txs)
        if bottom<=last or when<START or len(page['txs'])<50: return
        cursor='&before='+str(bottom)
        time.sleep(1)

def sol_value(tx):
    meta=tx['meta']
    if meta['err'] is not None: return 0
    msg=tx['transaction']['message']
    keys=msg['accountKeys']
    if any(k['pubkey']==SOL and k['signer'] for k in keys): return 0
    idx=next(i for i,k in enumerate(keys) if k['pubkey']==SOL)
    gain=meta['postBalances'][idx]-meta['preBalances'][idx]
    instructions=msg['instructions']+[ix for g in meta.get('innerInstructions') or [] for ix in g['instructions']]
    total=0
    for ix in instructions:
        p=ix.get('parsed',{})
        if ix.get('program')=='system' and p.get('type') in ('transfer','transferWithSeed'):
            info=p['info']
            if info['destination']==SOL and info['source']!=SOL: total+=int(info['lamports'])
    return max(0,min(total,gain))

def solana(last):
    urls=['https://solana-rpc.publicnode.com','https://api.mainnet-beta.solana.com']
    options={'limit':100,'commitment':'finalized'}
    while True:
        rows=rpc(urls,'getSignaturesForAddress',[SOL,options])
        for row in rows:
            if row['slot']<=last or row['blockTime']<START: return
            value=0
            if row['err'] is None:
                tx=rpc(urls,'getTransaction',[row['signature'],dict(encoding='jsonParsed',commitment='finalized',maxSupportedTransactionVersion=0)])
                value=sol_value(tx)
                time.sleep(.25)
            yield row['slot'],row['signature'],value
        if len(rows)<options['limit']: return
        options['before']=rows[-1]['signature']

def price(coin):
    try:
        data=request('https://api.kraken.com/0/public/Ticker?pair=XBTUSD,ETHUSD,SOLUSD')
        key={'btc':'XXBTZUSD','eth':'XETHZUSD','sol':'SOLUSD'}[coin]
        rate=Decimal(data['result'][key]['c'][0])
    except (OSError,ValueError,KeyError):
        data=request('https://api.coinbase.com/v2/exchange-rates?currency=USD')
        rate=1/Decimal(data['data']['rates'][coin.upper()])
    if rate<=0 or not rate.is_finite(): raise ValueError('No valid USD rate')
    return rate

def advance(coin, state, reader):
    old=state.get('height',0)
    height=old
    received={}
    for block,txid,value in reader(old):
        if block<=old: continue
        height=max(height,block)
        if value>0: received[txid]=value
    units=sum(received.values())
    amount=Decimal(state.get('usd','0'))
    if units: amount+=Decimal(units)*price(coin)/SCALE[coin]
    return dict(height=height,count=state.get('count',0)+len(received),
                units=str(int(state.get('units',0))+units),usd=format(amount,'.8f'),
                checked=int(time.time()))

if __name__=='__main__':
    dest=Path(sys.argv[1])
    totals=json.loads(dest.read_text()) if dest.exists() else {}
    for coin,reader in [('btc',bitcoin),('eth',ethereum),('sol',solana)]:
        for attempt in range(3):
            try:
                totals[coin]=advance(coin,totals.get(coin,{}),reader)
                print(coin,totals[coin]['count'],'confirmed incoming transactions')
                break
            except Exception as error:
                print(coin,type(error).__name__,str(error)[:100])
                if attempt<2: time.sleep(3)
        else:
            if coin not in totals: raise RuntimeError('Incomplete initial data')
            print('::warning::Keeping previous '+coin+' totals')
    dest.write_text(json.dumps(totals,sort_keys=True,indent=2)+'\n')
