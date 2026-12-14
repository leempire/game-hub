"""试演题与巡演互不影响，三星按实际计分校验。"""
from concurrent.futures import ThreadPoolExecutor
from copy import deepcopy
from threading import Barrier

import pytest

from app.game.masque import trials
from masque_answers import SOLUTIONS
from test_ws_uttt import client, user  # noqa: F401

URL = '/api/masque/trials'


@pytest.mark.parametrize('key', SOLUTIONS)
def test_trial_has_a_playable_three_star_solution(key):
    todo = deepcopy(trials.PLAYS[key])
    one, two, three = todo['stars']
    assert 0 < one < two < three
    assert trials.grade(key, one-1) == 0
    assert trials.grade(key, one) == 1
    assert trials.grade(key, two) == 2
    cards, masks, lead = SOLUTIONS[key]
    result = trials.perform(key, cards, masks, lead)
    assert result['events'][-1]['subtotal'] == result['points'] == three
    assert trials.grade(key, three) == 3 and trials.PLAYS[key] == todo


def test_trial_score_and_progress_isolation(client):
    me, them = (user(client, name)[2] for name in ('trystageone', 'trystagetwo'))
    assert client.get(URL).status_code == 401
    question = client.get(URL, headers=me).json()
    assert len(question['items']) == len(SOLUTIONS) == len(trials.PLAYS) == 18
    assert question['best'] == {}
    args = dict(op='start', mode='seed', seed='ABC', troupe='light', difficulty='tour', revision=0)
    run = client.post('/api/masque', json=args, headers=me).json()
    cards, masks, lead = SOLUTIONS['last']
    win = dict(key='last', cards=cards, masks=masks, lead=lead)
    result = client.post(URL, headers=me, json=win).json()
    assert result['stars'] == 3 and result['nextGap'] == 0
    assert result['result']['points'] == result['best']['points'] > 2**31
    assert client.post(URL, headers=me, json=win).json() == result
    retry = client.post(URL, headers=me, json=dict(key='last', cards=[1], masks=masks)).json()
    assert retry['stars'] == 0 and retry['nextGap'] > 0 and retry['best'] == result['best']
    assert client.get(URL, headers=me).json()['best'] == dict(last=result['best'])
    assert client.get(URL, headers=them).json() == question
    assert client.post('/api/masque', json=args, headers=me).json() == run
    saved = client.get('/api/masque', headers=me).json()
    assert saved['revision'] == 1 and saved['book'] == run['book'] and saved['run'] == run['run']


def test_only_the_given_cards_and_masks_can_score(client):
    auth = user(client, 'trystagethree')[2]
    item = dict(key='footlight', cards=[1], masks=['lantern'])
    for bad in (dict(points=500), dict(cards=[True]), dict(cards=[1, 1]), dict(cards=[300]),
                dict(cards=[1, 2, 3, 4, 5, 6]), dict(masks=['lantern', 'lantern']),
                dict(masks=['shadow']), dict(key='unknown'), dict(lead='lantern'), dict(revision=1)):
        assert client.post(URL, headers=auth, json=item | bad).status_code == 422
    assert client.get(URL, headers=auth).json()['best'] == {}


def test_same_user_concurrent_scores_keep_the_first_top_solution(client):
    auth = user(client, 'masktrialsrace')[2]
    cards, masks, _ = SOLUTIONS['footlight']
    moves = [cards[:i] for i in range(1, len(cards)+1)]
    ready = Barrier(len(moves))

    def perform(ids):
        ready.wait(timeout=10)
        return client.post(URL, headers=auth, json=dict(key='footlight', cards=ids, masks=masks))

    with ThreadPoolExecutor(max_workers=len(moves)) as pool:
        results = list(pool.map(perform, moves))
    assert all(r.status_code == 200 and r.json()['best']['points'] >= r.json()['result']['points']
               for r in results)
    expected = dict(points=702, stars=3, cards=cards, masks=masks)
    assert client.get(URL, headers=auth).json()['best'] == dict(footlight=expected)
    reverse = client.post(URL, headers=auth, json=dict(key='footlight', cards=cards[::-1], masks=masks)).json()
    assert reverse['result']['points'] == 702 and reverse['best'] == expected
