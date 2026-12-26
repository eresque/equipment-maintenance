"""Application rules for requests. The repository owns the row lock and writes."""

from datetime import datetime, UTC

from contracts import Problem, require


class State:
    transitions = {}

    def apply(self, action):
        if action not in self.transitions:
            raise Problem(409, "Заявка изменилась. Обновите карточку")
        return self.transitions[action]


class NewState(State):
    transitions = {"edit": "new", "cancel": "cancelled", "assign": "assigned"}


class AssignedState(State):
    transitions = {"start": "working"}


class WorkingState(State):
    transitions = {"comments": "working", "submit": "review"}


class ReviewState(State):
    transitions = {"return": "working", "accept": "closed"}


class TerminalState(State):
    transitions = {}


STATES = {
    "new": NewState(),
    "assigned": AssignedState(),
    "working": WorkingState(),
    "review": ReviewState(),
    "closed": TerminalState(),
    "cancelled": TerminalState(),
}

ROLES = {
    "edit": "operator",
    "cancel": "operator",
    "assign": "dispatcher",
    "start": "technician",
    "comments": "technician",
    "submit": "technician",
    "return": "dispatcher",
    "accept": "dispatcher",
}


class RequestService:
    def __init__(self, repository):
        self.repo = repository

    def create(self, data, key):
        require(self.repo.user, "operator")
        previous = self.repo.previous(key)
        if previous:
            if (
                previous.equipment_id != data.equipment_id
                or previous.initial_description != data.description
            ):
                raise Problem(409, "Этот ключ уже использован для другой заявки")
            return self.repo.get_visible(previous.id)
        return self.repo.create(data, key)

    def apply(self, id, action, data):
        require(self.repo.user, ROLES[action])
        current = self.repo.get_visible(id, lock=True)
        if current.version != data.version:
            raise Problem(409, "Заявка изменилась. Обновите карточку")
        after = STATES[current.status].apply(action)
        fields = {}
        if action == "assign":
            if data.due_at <= datetime.now(UTC):
                raise Problem(422, "Укажите будущий срок", "due_at")
            self.repo.check_assignment(data)
            fields = data.model_dump(exclude={"version"})
        elif action == "edit":
            fields["description"] = data.description
        return self.repo.save_with_event(current, action, after, data, fields)
