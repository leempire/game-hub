import React from 'react';
import { Image, StyleSheet, Text, View } from 'react-native';
import { useModalBackGuard } from './backGuard';
import { BattlePad } from './StarfallTouch';
import { equipment, type Battle } from './starfall';
import { starfallColors as c } from './theme';
import type { Send } from './StarfallControls';

type Props = {
  game: Battle; layout: ReturnType<typeof shopLayout>; recommended?: number;
  act: Send; close: () => void;
};

// Keep the hero and the camera's tap coordinates in the same free part of the field.
export function shopLayout(width: number, height: number, count: number) {
  const landscape = width >= height && width >= 410;
  const columns = landscape && height < 296 && width >= 620 ? 3 : 2;
  const rows = Math.ceil(count/columns);
  // Leave the walking stick and the most frequently used actions exposed.
  const left = landscape ? 130 : 8;
  const right = landscape && width >= 540 ? 182 : 8;
  const available = width-left-right;
  const w = Math.min(available,columns*204+22,landscape ? Math.max(252,available-144) : width);
  const y = landscape || height < 620 ? 6 : 60;
  const h = landscape ? Math.min(63+rows*100,height-12) :
    Math.min(63+rows*94,height-y-155,Math.max(250,height-y-287));
  const top = landscape ? (height-h)/2 : y;
  const x = landscape ? left : left+(available-w)/2;
  const field = height-(height > width ? 147 : 0);
  const focus: [number, number] = landscape
    ? [Math.min(width-80,x+w+(width-x-w)*.52),height*(available-w<116 ? .44 : .52)]
    : [width/2,top+h+(field-top-h)*.58];
  return {top,left:x,w,h,columns,rows,focus};
}

export function StarfallShop({game, layout, recommended, act, close}: Props) {
  useModalBackGuard(true,close);
  const me = game.players.find(p => p.id === game.you)!;
  const full = game.slots !== undefined && me.items.length >= game.slots;
  const {top,left,w,h,columns,rows} = layout;
  const tight = w/columns < 149;
  const small = tight || w/columns < 159 || h/rows < 112;
  const side = tight ? 24 : small ? 29 : 36;
  return <View style={[s.box,{top,left,width:w,height:h}]} testID="starfall-shop">
    <BattlePad style={StyleSheet.absoluteFill} priority={4}/>
    <View style={s.head} pointerEvents="box-none">
      <View pointerEvents="none" style={s.price}>
        <Text style={s.heading}>{w < 292 ? '商店' : '装备商店'}</Text>
        <Text style={s.gold}>{me.gold}{w >= 256 && ' 金币'}</Text>
        {!!game.slots && <Text style={s.info}>{me.items.length}/{game.slots}</Text>}
      </View>
      <BattlePad press={close} priority={5} testID="starfall-shop-back" style={s.close} accessibilityLabel="返回战场">
        <Text style={s.gold}>{w < 266 ? '返回' : '返回战场'}</Text>
      </BattlePad>
    </View>
    {Array.from({length:rows},(_,row) => <View key={row} style={s.row} pointerEvents="box-none">
      {game.shop.slice(row*columns,row*columns+columns).map((item,col) => {
        const i = row*columns+col;
        const owned = me.items.includes(i);
        const forge = owned && !me.forged?.includes(i) ? item.forge : undefined;
        const cost = forge?.cost ?? item.cost;
        const blocked = !forge && (full || owned);
        const disabled = blocked || cost > me.gold;
        const suggested = i === recommended && !blocked;
        const action = forge ? '锻造' : '购买';
        const effect = forge?.text ?? item.text;
        const label = blocked ? owned ? '已强化' : '已满' : action+' '+cost;
        return <BattlePad key={action+i} priority={5} testID={'starfall-order-'+i}
          accessibilityLabel={item.name+'，'+label+'，'+effect} disabled={disabled}
          press={() => act(forge ? 'forge' : 'buy',i)}
          style={[s.card,!disabled && s.available,suggested && s.recommended]}>
          <View pointerEvents="none" style={s.line}>
            <Image source={equipment[i]} style={{width:side,height:side}}/>
            <View style={{flex:1}}>
              <Text style={s.name}>{item.name}</Text>
              <Text style={disabled ? s.info : s.gold}>{label}</Text>
            </View>
            {!tight && (owned ? <Text style={s.owned}>已装备</Text> :
              suggested && <Text style={s.gold}>荐</Text>)}
          </View>
          <Text pointerEvents="none" style={[s.info, small && {fontSize:11}]}>{effect}</Text>
        </BattlePad>;
      })}
    </View>)}
  </View>;
}

const s = StyleSheet.create({
  box:{position:'absolute',padding:7,gap:5,borderRadius:17,backgroundColor:c.panel,borderColor:c.brass,borderWidth:1},
  head:{flexDirection:'row',alignItems:'center',gap:6,paddingLeft:5},
  price:{flex:1,flexDirection:'row',alignItems:'center',gap:8,flexWrap:'wrap'},
  heading:{fontSize:15,fontWeight:'900',color:c.pearl},
  info:{fontSize:12,color:c.steel,lineHeight:15},
  name:{fontSize:13,fontWeight:'800',color:c.pearl},
  gold:{color:c.gold,fontSize:13,fontWeight:'800'},
  owned:{color:c.mint,fontSize:11,width:35},
  row:{flex:1,flexDirection:'row',gap:5},
  close:{minHeight:44,paddingHorizontal:12,justifyContent:'center',alignItems:'center',
    borderRadius:11,borderWidth:1,borderColor:c.brass,backgroundColor:c.glass},
  card:{flex:1,justifyContent:'center',gap:3,paddingHorizontal:6,backgroundColor:c.ink,
    borderColor:c.track,borderRadius:10,borderWidth:1},
  line:{flexDirection:'row',alignItems:'center',gap:4},
  available:{backgroundColor:c.lake,borderColor:c.teams[0]},
  recommended:{borderColor:c.gold},
});
