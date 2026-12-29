"""Read-only totals plus a set of opt-in name IDs. Never save arbitrary notes."""
from datetime import datetime, timezone
from decimal import Decimal
import json
from pathlib import Path
import re
import sys
import time
from urllib.request import Request, urlopen

START = int(datetime.fromisoformat('2026-12-29T00:30:17+00:00').timestamp())
BTC = 'bc1qxtakc88se9mec76j9qe3myckm55hr2gelyqgkm'
ETH = '0xd3C65bD82ceC9fe968ECA95F5B2aCbe62586d20d'
SOL = 'AHaJUbJgsyu7xgTXoDpReNdPg5kbWW5QEGxU37665onT'
SCALE = {'btc':10**8, 'eth':10**18, 'sol':10**9}

# Codes are 1-based positions. Keep the name catalog append-only.
NAME_COUNT = len(json.loads((Path(__file__).resolve().parents[1]/'names.json').read_text(encoding='utf-8'))['names'])
TAG_SIZE = len('OD1-SHOW-00001')

def name_code(note):
    match = re.fullmatch(r'OD1-SHOW-([0-9]{5})', note) if isinstance(note, str) else None
    if match and 1 <= int(match[1]) <= NAME_COUNT:
        return int(match[1])

def hex_code(data):
    if isinstance(data, str) and len(data)==TAG_SIZE*2:
        try:
            return name_code(bytes.fromhex(data).decode('ascii'))
        except ValueError:
            return None

def bitcoin_code(tx):
    notes = [v.get('scriptpubkey','').lower() for v in tx['vout']
             if v.get('scriptpubkey','').lower().startswith('6a')]
    if len(notes)==1:
        for prefix in (f'6a{TAG_SIZE:02x}', f'6a4c{TAG_SIZE:02x}'):
            if notes[0].startswith(prefix):
                return hex_code(notes[0][len(prefix):])

def solana_code(tx):
    # Accept a single memo adjacent to a direct, signed native transfer.
    # No names from inner instructions, unrelated calls or ambiguous memos.
    msg=tx['transaction']['message']
    instructions=msg['instructions']
    signers={k['pubkey'] for k in msg['accountKeys'] if k['signer']}
    memos=[i for i,ix in enumerate(instructions) if ix.get('program')=='spl-memo']
    if len(memos)!=1: return None
    i=memos[0]
    code=name_code(instructions[i].get('parsed'))
    if not code: return None
    for j in (i-1,i+1):
        if not 0<=j<len(instructions): continue
        ix=instructions[j]
        parsed=ix.get('parsed',{})
        if ix.get('program')!='system' or not isinstance(parsed,dict) or parsed.get('type')!='transfer':
            continue
        info=parsed['info']
        if info['destination']==SOL and info['source'] in signers and int(info['lamports'])>0:
            return code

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
                value=bitcoin_value(tx)
                yield status['block_height'],tx['txid'],value,bitcoin_code(tx) if value else None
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
            data=tx.get('input') or ''
            code=hex_code(data[2:]) if value and data.startswith('0x') else None
            yield height,txid,value,code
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
            code=None
            if row['err'] is None:
                tx=rpc(urls,'getTransaction',[row['signature'],dict(encoding='jsonParsed',commitment='finalized',maxSupportedTransactionVersion=0)])
                value=sol_value(tx)
                if value: code=solana_code(tx)
                time.sleep(.25)
            yield row['slot'],row['signature'],value,code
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
    codes={n for n in state.get('publicCodes',[]) if type(n) is int and 1<=n<=NAME_COUNT}
    for block,txid,value,*extra in reader(old):
        if block<=old: continue
        height=max(height,block)
        if value>0 and txid not in received:
            received[txid]=value
            if len(extra)==1 and type(extra[0]) is int and 1<=extra[0]<=NAME_COUNT:
                codes.add(extra[0])
    units=sum(received.values())
    amount=Decimal(state.get('usd','0'))
    if units: amount+=Decimal(units)*price(coin)/SCALE[coin]
    return dict(height=height,count=state.get('count',0)+len(received),
                units=str(int(state.get('units',0))+units),usd=format(amount,'.8f'),
                checked=int(time.time()),publicCodes=sorted(codes))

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
