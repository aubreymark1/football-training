"""Team responsibilities used by the official pages and the room assistant."""


def leads_team(user):
    return bool(user and (user['role']=='admin' or user['is_captain']))


def manages_matches(user, appointed):
    return bool(user and (user['role']=='admin' or appointed))
